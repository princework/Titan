# Titan Store Lifecycle Management

Proof of concept for the life of a store: opening, renovation, conversion, relocation and closure. React and Express, hosted on Zoho Catalyst AppSail.

Needs Node.js 22.

    npm install
    cp .env.example .env      # set DEMO_USER and DEMO_PASSWORD
    npm test
    npm run dev               # http://localhost:5173

- Logo: save the official file as `client/public/brand/logo.svg`
- Stores: `npm run import:stores -- stores.csv` (save Excel as CSV first)
- AI review: add `OPENAI_API_KEY` and `OPENAI_MODEL` to `.env`
- Deploy: `npm run build:appsail -- --with-stores`, then `catalyst deploy --only appsail:titan-slm`

People, requests and market data are samples.
