# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

ChurchyBot is a Discord bot built with discord.js v14. It uses ES modules (`"type": "module"`) throughout.

## Commands

- `npm run dev` — run locally with nodemon (auto-reloads on changes, ignores `data/`)
- `npm start` — run with node directly
- `./start.sh` — legacy VM start (git pull, npm install, node index.js)
- Production runs on Railway via the `Dockerfile`; pushes to master deploy automatically. Railway service settings live in `.railway/railway.ts` (preview with `railway config plan`, apply with `railway config apply --yes`); the data volume must stay declared there or an apply will detach it

No test framework or linter is configured.

## Architecture

**Entry point:** `index.js` — initializes the Discord client, dynamically loads all modules from `modules/`, registers slash commands with the Discord REST API, and sets up event handlers.

**Module system:** Each file in `modules/` exports a default function `(client) => { ... }` that receives the Discord client and can attach event listeners. Modules optionally export slash commands in two ways:
- Single command: `export const command` (SlashCommandBuilder) + `export const execute` (handler)
- Multiple commands: `export const commands` (array of `{command, execute}`)

**Utilities:** `util.js` exports `getChurchybotCommand(message)` for parsing prefix-based commands (`churchybot <cmd>` or `@mention <cmd>`) and `DEVMODE` flag (`NODE_ENV === 'development'`).

**Data persistence:** JSON files stored in the data directory (`DATA_DIR` from `util.js`, defaults to `data/`, git-ignored; override with `CHURCHYBOT_DATA_DIR`). Modules get file paths via `dataFile('plusplus.json')` etc. In Railway this is a volume mounted at `/data`. Always read and write these files with `loadJson(file, fallback)` and `saveJson(file, data)` from `util.js`: saves are atomic (temp file + rename), a corrupt file is restored from the newest good backup (or stops the bot rather than being overwritten), and `backupData()` keeps 14 daily copies under `backups/` in the data directory.

**External services:**
- OpenAI SDK (`openai`) for `/dalle` (Images API) and `/chatgpt` (Responses API, also available as `/slop`, with a `generate_image` function tool so the model can answer with an image); generated images are uploaded to Discord as message attachments
- Brave Search API image search (`image-search.js`) for `/imageme` and friends, and for the `search_images` function tool that lets `/chatgpt` find existing images

## Environment Variables

- `CHURCHYBOT_DISCORD_TOKEN` (required)
- `CHURCHYBOT_OPENAI_API_KEY` (for dalle/chatgpt commands)
- `CHURCHYBOT_BRAVE_API_KEY` (for image search)
- `CHURCHYBOT_DATA_DIR` (persisted state directory, default `data/`)
- `NODE_ENV=development` enables dev mode (shorter timeouts, test behaviors)

## Key Conventions

- All modules use ES module syntax (`import`/`export`)
- Long-running slash command handlers call `responder.deferReply()` before async work, then `responder.editReply()` with results
- Bot logs to a Discord channel named "developers-developers"
- Errors thrown by a slash command's `execute` are caught in `index.js` and reported to the user; other unhandled rejections are logged instead of crashing the bot
- The client restricts `allowedMentions` to user mentions, so echoed user text cannot ping `@everyone` or roles; a message that must do so has to pass its own `allowedMentions`
- Slash commands are registered to both a test guild (immediate updates) and globally (production)
