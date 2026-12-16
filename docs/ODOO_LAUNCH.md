# Odoo launch from OrgFlow

The CEO role lands on the executive dashboard after authentication and can open Odoo from the dashboard or app launcher. Other roles do not see the Odoo shortcut.

OrgFlow opens Odoo in a separate browser tab. The default development address is `http://localhost:8069`, which is Odoo's standard local web port. Set `NEXT_PUBLIC_ODOO_URL` to the browser-accessible Odoo address for your company, for example `https://erp.example.com`, before building or starting the web app. Restart the web app after changing it.

Odoo remains responsible for its own sign-in and permissions. This shortcut does not create single sign-on or synchronize OrgFlow accounts with Odoo.
