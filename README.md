# Twenty One — Game Server

The real-time multiplayer server for **Twenty One**, a 1v1 blackjack duel with a killer twist.

**Play it live:** [tannerplayz.com/twenty-one](https://tannerplayz.com/twenty-one)

Two players take turns hitting or standing to get closest to the target number. Whoever loses a round moves one step closer to the "killer," and the first player it reaches loses the match. Trump cards bend the rules mid-round: they can raise the bet, change the target number, or steal and edit cards.

The game is inspired by the *Twenty-One* game on Roblox (itself based on a minigame from *Resident Evil 7*), with my own trump cards, killers and game modes on top.

## Features

- **33 trump cards** that interact with each other: number draws, bet changers, target changers ("Go For" cards), hand editors and table-trump removers.
- **Three killers, each with its own rules:** the Saw (a shared tug-of-war), the Electric Chair (separate charge meters for each player) and the Bomb (a shared, shrinking pool of wires). Their settings were tuned with randomized match simulations so all three produce similar match lengths.
- **Game modes:** Blitz, Quickdraw, Cipher, Mind Reader and Mirror.
- **Matchmaking:** public quick match with a vote to ban a killer before the match, plus private rooms with settings chosen by the host.
- **Bots:** a "perfect" bot, a human-like bot that makes realistic mistakes, and a matchmaking-fallback bot that joins when no one else is queued and mimics human thinking time.
- **Interactive tutorial** that runs on the real game engine, played against a scripted opponent.
- **Server-authoritative play:** the server holds the true game state and hides each player's hidden cards and internal bot data before anything is sent to a client. Disconnected players get a grace period to reconnect.

## How the code is organized

| File | Responsibility |
|---|---|
| `index.js` | Socket.IO server, client event handlers, username validation and building what each player is allowed to see |
| `gameRoom.js` | Rooms, matchmaking, turn timers, reconnection and running bot turns |
| `gameLogic.js` | The rules engine: dealing, hit/stand, trump card effects, round resolution and the three killers |
| `botLogic.js` | Bot decision-making and human-like timing |
| `tutorialScripts.js` | Step-by-step tutorial scripts |
| `bannedWords.js` | Username filter list |

## Tech stack

Node.js, Express, Socket.IO. Runs on AWS EC2 (Ubuntu) under PM2, behind an Nginx reverse proxy at `servers.tannerplayz.com/twenty-one`.

## Deployment

Every push to `main` triggers a GitHub Actions workflow (`.github/workflows/deploy.yml`). It connects to the EC2 server over SSH, pulls the latest code, installs dependencies and reloads the PM2 process with no downtime.

## Related repositories

- [tannerplayz-cloudflare](https://github.com/Troyota2/tannerplayz-cloudflare): the website and game clients
- [tannerplayz-server-tien-len](https://github.com/Troyota2/tannerplayz-server-tien-len): the Tiến Lên game server
- [tannerplayz-server-hub](https://github.com/Troyota2/tannerplayz-server-hub): the server status page

## License

© 2026 Troy Boussarath. All rights reserved. The code is public so people can read it. Please don't copy or redistribute it.
