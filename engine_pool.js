const { spawn } = require('child_process');
const path = require('path');
const EventEmitter = require('events');

class EngineWorker {
    constructor(id, enginePath) {
        this.id = id;
        this.process = spawn(enginePath);


        this.process.on('error', (err) => {
            console.error(`\n[FATAL] Worker ${id} failed to spawn.`);
            console.error(`Path tried: ${enginePath}`);
            console.error(`Error details:`, err);
        });

        this.busy = false;
        this.currentJob = null;

        // Handle raw data from Stockfish
        this.process.stdout.on('data', (data) => this.handleOutput(data));
        this.process.stderr.on('data', (data) => console.error(`Worker ${id} Err:`, data.toString()));

        // Initialize UCI
        this.process.stdin.write('uci\n');
    }

    handleOutput(data) {
        const output = data.toString();

        // If we have a job, let the job's specific parser handle the line
        if (this.currentJob && this.currentJob.parser) {
            const finished = this.currentJob.parser(output, this.currentJob);
            if (finished) {
                this.finishJob();
            }
        }
    }

    assignJob(job) {
        this.busy = true;
        this.currentJob = job;

        // 1. Configure Engine for this specific job
        if (job.type === 'PLAY') {
            this.process.stdin.write(`setoption name Threads value 1\n`);
            this.process.stdin.write(`setoption name UCI_LimitStrength value true\n`);
            this.process.stdin.write(`setoption name UCI_Elo value ${job.skill}\n`);
            this.process.stdin.write(`setoption name Ponder value false\n`);
            this.process.stdin.write(`position fen ${job.fen}\n`);
            this.process.stdin.write(`go movetime ${job.moveTime} depth ${job.moveDepth}\n`); // Use time/depth limit for play
        }
        else if (job.type === 'ANALYZE') {
            // Analysts usually run at max skill to find the 'truth'
            this.process.stdin.write(`setoption name Skill Level value 20\n`);
            this.process.stdin.write(`position fen ${job.fen}\n`);
            this.process.stdin.write(`go depth ${job.depth}\n`);
        }
    }

    finishJob() {
        this.busy = false;
        this.currentJob = null;
        // Emit event to pool manager saying "I'm ready for more!"
        this.onFree(this);
    }
}

class EnginePool extends EventEmitter {
    constructor(poolSize, enginePath) {
        super();
        this.workers = [];
        this.queue = [];
        this.enginePath = enginePath;

        // Initialize Workers
        for (let i = 0; i < poolSize; i++) {
            const worker = new EngineWorker(i, enginePath);
            // When a worker finishes, try to process the next job in queue
            worker.onFree = (w) => this.processQueue(w);
            this.workers.push(worker);
        }
    }

    // Add a job to the queue
    submit(job) {
        this.queue.push(job);
        this.processQueue();
    }

    processQueue(specificWorker = null) {
        if (this.queue.length === 0) return;

        // Find an idle worker (or use the one that just finished)
        const worker = specificWorker || this.workers.find(w => !w.busy);

        if (worker && !worker.busy) {
            const job = this.queue.shift(); // FIFO Queue
            worker.assignJob(job);
        }
    }
}

module.exports = EnginePool;