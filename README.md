# adaptive-stockfish
A web based chess game against Stockfish that adapts to your skill level.
![This image shows what should be displayed in your web browser after navigating to application page.](examples/functioning_webpage.png "Functioning Webpage")


* [Install & Usage](#install--usage)
  * [Docker Setup](#docker-setup)
    * [Installation](#installation)
    * [Usage](#usage)
  * [Manual Setup](#manual-setup)
    * [Prerequisites](#prerequisites)
    * [Installation](#installation-1)
    * [Usage](#usage-1)
* [Customization](#customization)
  * [Choosing alternate Stockfish versions](#choosing-alternate-stockfish-versions)
  * [Changing the server port](#changing-the-server-port)
* [Dependencies](#dependencies)
* [Credits](#credits)


---

## Install & Usage
### Docker Setup

*Note: The Docker container uses Stockfish 12 by default. To change the Stockfish version, see [Choosing alternate Stockfish versions](#choosing-alternate-stockfish-versions).*
#### Installation
1. Clone the git repo.
    ```
    git clone https://github.com/mbragg-spear/adaptive-stockfish.git
    cd adaptive-stockfish
    ```

2. Build the Docker container (may take some time as it compiles Stockfish).
    ```
    docker build -t adaptive-chess .
    docker run -p 3000:3000 --name my-chess-server adaptive-chess
    ```
#### Usage
    docker run -p 3000:3000 --name my-chess-server adaptive-chess

After running, open any web browser and navigate to `127.0.0.1:3000` to begin playing.

---

### Manual Setup
#### Requirements
- `Node.js`
- `npm`


#### Installation
1. Clone the repo and install dependencies.
    ```
    git clone https://github.com/mbragg-spear/adaptive-stockfish.git
    cd adaptive-stockfish
    ```
2. Install dependencies
    ```
    npm install
    ```
3. Download your preferred Stockfish engine from https://stockfishchess.org/download/

    *Note: This project was made using Stockfish 12, although the current version is 17.1 as of 03/30/2025. To use older versions, see [Choosing alternate Stockfish versions](#choosing-alternate-stockfish-versions).*

4. Extract the downloaded Stockfish binary to `adaptive-chess/engine/stockfish`.

#### Usage
```
node server.js
```
After running, open any web browser and navigate to `127.0.0.1:3000` to begin playing.

---

## Customization
This section details how to customize different parts of the application.


### Choosing alternate Stockfish versions

#### With Docker installation
Docker installs will require rebuilding the entire container.
1. Clone the repo as shown in the [installation instructions](#installation).
2. Open the `Dockerfile` in any text editor.
3. Edit line 16 to change `sf_12` to the Git branch for the Stockfish version you want.
4. Build and use container as shown in the [Docker install instructions](#installation).

#### With manual installation
For most CPUs, it should be sufficient to use one of the releases from the official [Stockfish archived releases](https://drive.google.com/drive/folders/1nzrHOyZMFm4LATjF5ToRttCU0rHXGkXI?usp=share_link) on Google Drive.

Select the folder for the version you want and download the .zip file appropriate to your CPU architecture, then resume the [Installation](#installation-1) section at step 3.

If you are using a less common CPU architecture (Ex. aarch64) you may need to build the Stockfish version you want from the source.

1. Install tools for building.
    #### Ubuntu/Debian
    ```
    sudo apt install git g++ make -y
    ```
    #### Redhat Linux/Fedora
    ```
    sudo yum install git g++ make -y
    ```
    #### MacOS
    ```
    brew install git g++ make -y
    ```

2. Execute the build steps (OS independent)
    ```
    # Clone the Stockfish repo
    git clone https://github.com/official-stockfish/Stockfish.git

    # Enter the folder
    cd Stockfish

    # Switch to the tag for the version you want.
    # (The tag for version 12 is 'sf_12')
    git checkout sf_12

    # Enter the source folder
    cd src

    # Build it (using 4 CPU cores)
    make -j4 build ARCH=armv8 # Change this ARCH= to match your CPU architecture.
    ```

3. Resume the [Installation](#installation-1) section at step 3, using the newly compiled `./stockfish` binary.

---

### Changing the server port
The server hosting this application runs on port 3000 by default. To edit the port number, follow these steps.
#### Docker Installation
When running the Docker container, simply edit the command line to reflect your desired port number.
```
docker run -p *your port number*:3000 --name my-chess-server adaptive-chess
```
#### Manual Installation
1. Clone the repo as shown in the [installation instructions](#installation-1).
2. Open `server.js` in any text editor.
3. Change the value of `SERVER_PORT` on line 13 to your desired port number.
4. Continue installation and usage as normal in the [installation instructions](#installation-1).

## Dependencies
- [`chess.js`](https://github.com/jhlywa/chess.js) for the chess game engine.
- [`axios`](https://axios-http.com/) for asynchronous HTTP requests.
- [`socket.io`](https://socket.io/) for web socket handling.
- [`express`](https://expressjs.com/) for web client framework.
- [`uuid`](https://github.com/uuidjs/uuid) for user session tracking in logs.

## Credits
- Chess piece icons provided by [WikiMedia Commons PNG Chess Pieces](https://commons.wikimedia.org/wiki/Category:PNG_chess_pieces/Standard_transparent).
- Chess AI provided by [Stockfish](https://stockfishchess.org/).