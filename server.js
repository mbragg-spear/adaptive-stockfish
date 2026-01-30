const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const EnginePool = require('./engine_pool'); // Import our engine pool

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public'));

const SERVER_PORT = 3000;

// Create a Pool of 4 Engines
// This is enough to handle ~20-50 concurrent casual games
const ENGINE_PATH = path.join(__dirname, 'engine', 'stockfish');
const pool = new EnginePool(4, ENGINE_PATH);

// Store user state (Skill Level)
const userState = {};

io.on('connection', (socket) => {
    const now = new Date();
    const formattedDateTime = now.toLocaleString();
    console.log('Player connected: [', socket.id, '] [', formattedDateTime, ']');
    // Default initialization
    userState[socket.id] = { skill: 400, botMoveTime: 100, botSearchDepth: 2, ponderEnabled: false};


    /*
    // Handle UUID restoration (NOT IMPLEMENTED)
    socket.on('restoreUUID', (savedUUID) => {
        // Update Server State
        userState[socket.id].skill = skill;
        console.log(`[${socket.id}] Restored player UUID [${socket.id} -> ${savedUUID}]`);
    });
    */


    // Handle Skill Restoration
    socket.on('restoreSkill', (savedSkill) => {
        let skill = parseInt(savedSkill);
        if (!isNaN(skill)) {
            // Clamp value
            skill = Math.max(0, Math.min(3190, skill));

            // Update Server State
            userState[socket.id].skill = skill;
            console.log(`[${socket.id}] Restored skill to Level ${skill}`);

            socket.emit('skillUpdate', skill);
        }
    });

    socket.on('restoreTime', (savedTime) => {
        let moveTime = parseInt(savedTime);

        if (!isNaN(moveTime)) {
            // Clamp value
            moveTime = Math.max(100, Math.min(1000, moveTime));

            // Update Server State
            userState[socket.id].botMoveTime = moveTime;
            console.log(`[${socket.id}] Restored time to ${moveTime}ms`);

            socket.emit('timeUpdate', moveTime);
        }

    });

    socket.on('restoreDepth', (savedDepth) => {
        let moveDepth = parseInt(savedDepth);
        if (!isNaN(moveDepth)) {
            // Clamp value
            moveDepth = Math.max(2, Math.min(250, moveDepth));

            // Update Server State
            userState[socket.id].botSearchDepth = moveDepth;
            console.log(`[${socket.id}] Restored depth to ${moveDepth} moves`);

            socket.emit('depthUpdate', moveDepth);
        }

    });

    socket.on('playerMove', ({ fen, move }) => {
        const currentUser = userState[socket.id];

        // --- JOB 1: THE OPPONENT (High Priority) ---
        // We want the bot to reply as fast as possible.
        pool.submit({
            type: 'PLAY',
            fen: fen, // The board AFTER user moved
            skill: currentUser.skill,
            moveTime: currentUser.botMoveTime,
            moveDepth: currentUser.botSearchDepth,
            ponderEnabled: currentUser.ponderEnabled,

            // Custom Parser: How to read Stockfish output for a MOVE
            parser: (output, job) => {
                if (output.includes('bestmove')) {
                    const bestMove = output.split('bestmove ')[1].split(' ')[0];
                    socket.emit('engineMove', bestMove);
                    return true; // Job is finished
                }
                return false; // Keep listening
            }
        });


        // Helper: Count total material (pieces) on board to detect Endgame
        function countPieces(fen) {
            // FEN looks like: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
            const position = fen.split(' ')[0];
            // Remove slashes and numbers (empty squares), leave only letters (pieces)
            const pieces = position.replace(/[\d/]/g, '');
            return pieces.length;
        }

        // --- JOB 2: THE ANALYST (Background Priority) ---
        // The analyst doesn't need to reply as fast, just update when it can.
        pool.submit({
            type: 'ANALYZE',
            fen: fen,
            depth: 15,

            parser: (output, job) => {
                // We look for the final depth info line
                if (output.includes(`info depth ${job.depth}`) &&
                   (output.includes('score cp') || output.includes('score mate'))) {

                    let score = 0;
                    let skillAdjustment = 0;
                    let timeAdjustment = 0;
                    let depthAdjustment = 0;
                    let ponderEnabled = true; // Lets Stockfish ponder its next move while the player thinks. (NOT IMPLEMENTED)

                    // 1. Determine Game Phase Multiplier
                    const moveNumber = parseInt(fen.split(' ')[5]); // FEN stores move number at the end
                    const pieceCount = countPieces(fen);

                    let phaseMultiplier = 1.0;

                    // A. OPENING DAMPING
                    if (moveNumber <= 10) {
                        // "Book Moves" shouldn't skyrocket difficulty.
                        // We dampen adjustment by 80%
                        phaseMultiplier = 0.2;
                        console.log(`[Phase] Opening (Move ${moveNumber}). Damping adjustment.`);
                    }
                    // B. ENDGAME DAMPING
                    else if (pieceCount <= 6) {
                        // "Obvious" endgame moves shouldn't spike difficulty.
                        phaseMultiplier = 0.5;
                        console.log(`[Phase] Endgame (${pieceCount} pieces). Damping adjustment.`);
                    }

                    // CASE 1: Checkmate detected
                    if (output.includes('score mate')) {
                        const parts = output.split('score mate ')[1].split(' ');
                        const mateIn = parseInt(parts[0]);

                        if (mateIn > 0) { // mateIn > 0: Bot mates User (User is losing BADLY) -> Make easier
                            skillAdjustment = -150;
                            timeAdjustment = -200;
                            depthAdjustment = -8;
                            ponderEnabled = false;
                        }
                        else { // mateIn < 0: User mates Bot (User is winning) -> Make harder
                            skillAdjustment = +150;
                            timeAdjustment = 200;
                            depthAdjustment = 8;
                            ponderEnabled = true;
                        }
                    }
                    // CASE 2: Normal Centipawn evaluation
                    else if (output.includes('score cp')) {
                        const parts = output.split('score cp ')[1].split(' ');
                        score = parseInt(parts[0]);

                        // NOTE: Score is from the BOT'S perspective (Side to move)
                        // Score > 0: Bot is winning
                        // Score < 0: User is winning

                        if (score > 200) { // Bot winning big -> Decrease Skill
                                skillAdjustment = Math.round( -50 * phaseMultiplier);
                                timeAdjustment =  Math.round(-100 * phaseMultiplier);
                                depthAdjustment = Math.round(  -4 * phaseMultiplier);
                                ponderEnabled = false;
                        }
                        else if (score > 50) { // Bot winning -> Decrease Skill slightly
                                skillAdjustment = Math.round(-25 * phaseMultiplier);
                                timeAdjustment =  Math.round(-50 * phaseMultiplier);
                                depthAdjustment = Math.round( -2 * phaseMultiplier);
                                ponderEnabled = false;
                        }
                        else if (score < -200) { // User winning big -> Increase Skill
                                skillAdjustment = Math.round( 25 * phaseMultiplier);
                                timeAdjustment =  Math.round(100 * phaseMultiplier);
                                depthAdjustment = Math.round(  2 * phaseMultiplier);
                                ponderEnabled =   true;
                        }
                        else if (score < -50) { // User winning -> Increase Skill slightly
                                skillAdjustment = Math.round( 25 * phaseMultiplier);
                                timeAdjustment =  Math.round( 50 * phaseMultiplier);
                                depthAdjustment = Math.round(  4 * phaseMultiplier);
                                ponderEnabled =   false;
                        }
                    }

                    // Apply the adjustment if needed
                    if (skillAdjustment !== 0 || timeAdjustment !== 0 || depthAdjustment !== 0) {
                        const newSkill = Math.max(0, Math.min(3190, currentUser.skill + skillAdjustment));
                        const newTime = Math.max(100, Math.min(1000, currentUser.botMoveTime + timeAdjustment));
                        const newDepth = Math.max(2, Math.min(300, currentUser.botSearchDepth + depthAdjustment));

                        // Only emit update if a value actually changed
                        if (newSkill !== currentUser.skill || newTime !== currentUser.botMoveTime || newDepth !== currentUser.botSearchDepth) {
                            // Update user values
                            currentUser.skill = newSkill;
                            currentUser.botMoveTime = newTime;
                            currentUser.botSearchDepth = newDepth;

                            // Send updates to the webpage
                            socket.emit('skillUpdate', currentUser.skill);
                            socket.emit('timeUpdate', currentUser.botMoveTime);
                            socket.emit('depthUpdate', currentUser.botSearchDepth);

                            // Print values to console
                            console.log(`[${socket.id}] Adaptive: Score ${score}, Skill -> ${newSkill} | MoveTime -> ${newTime} | SearchDepth -> ${newDepth}`);
                        }
                    }

                    return true; // Job finished
                }

                // Fallback: If Stockfish finds a mate very early before depth 15
                if (output.includes('bestmove') && !output.includes('ponder')) return true;

                return false;
            }
        });
    });

    socket.on('disconnect', () => {
        delete userState[socket.id];
    });
});

server.listen(SERVER_PORT, () => {
    console.log('Server running on :', SERVER_PORT);
});