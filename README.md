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
    CHURCHYBOT_GCS_CREDENTIALS - Google service account key JSON (only needed off Google Cloud;
                                 otherwise default credentials are used) for saving generated images

Optional

    CHURCHYBOT_DATA_DIR - directory for persisted JSON state (default: ./data)
    NODE_ENV=development - dev mode (shorter timeouts, test behaviors)

Deploying to Railway
--------------------

The repo includes a `Dockerfile` and `railway.json`, so Railway builds and deploys on every push to master.

1. Create a new Railway project from this GitHub repo.
2. Add a Volume to the service and mount it at `/data` (the Dockerfile sets `CHURCHYBOT_DATA_DIR=/data`).
3. Set the environment variables above in the service's Variables tab. Paste the service account key
   JSON as a single line into `CHURCHYBOT_GCS_CREDENTIALS`.
4. To migrate existing state, copy the JSON files from your old `data/` directory into the volume
   (e.g. `railway ssh` then paste, or temporarily add a one-off copy step).

The bot has no HTTP server, so no public networking or port is needed.

Modules
-------

Bot loads up all JS files in /modules and looks for a function that is the default export. This function expects the
client and can then sets up whatever it wants to do (listen for messages, operate on the server, etc)
