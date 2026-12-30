# NestOps

A web app for running a PG (paying-guest accommodation): rooms, tenants, rent, KYC, visitors and complaints in one place. Owners, staff and tenants each get their own portal.

![Owner dashboard](docs/screenshots/owner-dashboard.png)

## Features

**Owner**
- Dashboard and reports on revenue, occupancy and pending rent
- Properties, rooms and beds, showing who is in each bed
- Tenant invites by email, with the room, bed and rent already set
- Rent records, expenses, KYC checks, complaints, notices and staff

**Tenant**
- Pay rent online through Razorpay
- Upload KYC documents, raise complaints and read notices
- Register visitors and share their gate passes

**Staff**
- Approve visitors and check gate passes at the entrance, by QR code or 6-digit number

| Rooms and beds | Visitor gate pass |
| --- | --- |
| ![Rooms and beds](docs/screenshots/rooms-and-beds.png) | ![Gate pass](docs/screenshots/gate-pass.png) |

The screenshots show made-up demo data.

## Access and security

- Accounts are by invitation. Only the first owner can sign up, on a new system.
- A tenant's access ends 30 days after moving out.
- Passwords are stored as bcrypt hashes. Changing a password signs out other sessions.
- Repeated sign-in attempts are limited.
- KYC files are checked on upload and have no public link.

## Built with

Next.js 16, React 19, TypeScript, Tailwind CSS, Microsoft SQL Server, Razorpay, Nodemailer and Recharts.

## Run it on your computer

You need Windows, [Node.js](https://nodejs.org) 20.9 or newer, Microsoft SQL Server, and ODBC Driver 17 for SQL Server. The app connects to SQL Server with your Windows account.

1. Download the code and install its packages:

   ```
   git clone https://github.com/Mahasweta03/NestOps-PG-Management-system.git
   cd NestOps-PG-Management-system
   npm install
   ```

2. Open `db/setup.sql` in SQL Server Management Studio and run it. It creates the `nestops_db` database. The files in `db/migrations` are only for updating an older database.

3. Copy `.env.example` to `.env.local` and fill in:

   | Setting | Value |
   | --- | --- |
   | `MSSQL_SERVER` | Your SQL Server's name, such as `localhost` or `localhost\SQLEXPRESS` |
   | `MSSQL_PORT` | Leave empty for SQL Server on the same computer |
   | `JWT_SECRET` | A long random text that you keep private |
   | `RAZORPAY_...` | Optional: Razorpay test keys, for online rent payment |
   | `SMTP_...` | Optional: an email account, for sending invites and password resets |

   Never commit `.env.local`.

4. Start the app and open <http://localhost:3000>:

   ```
   npm run dev
   ```

5. On the login page, choose **Set up the owner account**. On the empty dashboard, **Load demo data** adds sample properties and tenants. The demo passwords are random and shown only once, so copy them.

## Tests

```
npm run build
npm run test:integration
```

The tests need `sqlcmd` and a local SQL Server. They create a temporary database and delete it afterwards, without touching your own data.

## Status

This is a demo project. Payments use Razorpay's test mode, so no real money moves.
