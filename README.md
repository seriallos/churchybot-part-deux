ChurchyBot Part Deux
====================

A poorly coded chat bot for Discord

Development
-----------

Need recent NodeJS

    npm install
    npm run dev

Environment Variables
---------------------

Required for operation:

    CHURCHYBOT_DISCORD_TOKEN - Discord bot token

Required for imageme module

    CHURCHYBOT_GOOGLE_CSE_ID - Google Custom Search ID
    CHURCHYBOT_GOOGLE_CSE_KEY - Google Custom Search Key

Required for dalle/chatgpt commands

    CHURCHYBOT_OPENAI_API_KEY - OpenAI API key

Optional

    CHURCHYBOT_DATA_DIR - directory for persisted JSON state (default: ./data)
    NODE_ENV=development - dev mode (shorter timeouts, test behaviors)

Deploying to Railway
--------------------

The repo includes a `Dockerfile`, and Railway builds and deploys on every push to master. Service settings
(builder, restart policy, replicas, the `/data` volume) live in `.railway/railway.ts`; after editing it, run
`railway config plan` to preview and `railway config apply --yes` to apply. Variables are managed in the
Railway dashboard, not in that file.

1. Create a new Railway project from this GitHub repo.
2. Add a Volume to the service and mount it at `/data` (the Dockerfile sets `CHURCHYBOT_DATA_DIR=/data`).
3. Set the environment variables above in the service's Variables tab.
4. To migrate existing state, copy the JSON files from your old `data/` directory into the volume
   (e.g. `railway ssh` then paste, or temporarily add a one-off copy step).

The bot has no HTTP server, so no public networking or port is needed.

Modules
-------

Bot loads up all JS files in /modules and looks for a function that is the default export. This function expects the
client and can then sets up whatever it wants to do (listen for messages, operate on the server, etc)
