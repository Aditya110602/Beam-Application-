# Odoo launch and integration

The CEO role can open Odoo from the executive dashboard or app launcher. The link is a browser shortcut; Odoo remains responsible for its own sign-in and permissions.

## Configure the instance

Set the browser address in `apps/web/.env.local`:

```dotenv
NEXT_PUBLIC_ODOO_URL=https://your-instance.odoo.com
```

Set the server connection in `apps/api/.env`:

```dotenv
ODOO_BASE_URL=https://your-instance.odoo.com
ODOO_DATABASE=your_database
ODOO_USERNAME=integration-bot@your-company.com
ODOO_API_KEY=your-dedicated-api-key
ODOO_API_MODE=json2
ODOO_COMPANY_ID=1
```

`ODOO_USERNAME` is only needed by the legacy JSON-RPC connector. Odoo JSON-2 authenticates with the API key directly. `ODOO_DATABASE` can be omitted when JSON-2 can select the database from the host name. `ODOO_COMPANY_ID` is a mapping hint for future record synchronization.

Use a dedicated Odoo integration user with only the permissions the connector needs. Keep the API key in the API environment; it is never sent to the browser. The Administration → Integrations page shows configuration state and can test server reachability and API authentication without returning the key.

The connector uses JSON-2 for Odoo 19 and newer. `ODOO_API_MODE=auto` selects JSON-2 for version 19+ and legacy JSON-RPC for earlier versions; `json2` and `legacy-jsonrpc` can be selected explicitly. Odoo Online external API access depends on the subscription plan.

The current adapter verifies reachability and credentials. It does not synchronize business records yet. Before syncing users, tasks, inventory, production, or accounting, define which system owns each field, the Odoo model and field mapping, and conflict rules. This keeps Odoo as the source of truth where intended and avoids duplicate or overwritten records.

Restart the API after changing `apps/api/.env` and restart the web app after changing `NEXT_PUBLIC_ODOO_URL`.
