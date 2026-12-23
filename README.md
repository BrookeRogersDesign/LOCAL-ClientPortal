# LOCAL Digital Marketing Hub

A shared marketing hub with four sections: calendar, social media, email marketing, and projects & requests.

- **Site:** https://brookerogersdesign.github.io/LOCAL-ClientPortal/
- **Stack:** plain HTML and JavaScript on GitHub Pages. Logins, entries and images live in Supabase, not in this repository.

| File | What it is |
|---|---|
| `index.html` | The hub |
| `login.js` | Sign-in, saving and images |
| `config.js` | Which Supabase project to use |
| `setup.sql` | One-time database setup |
| `vendor/supabase.js` | Supabase's library, version 2.117.3 (MIT) |

## One-time setup

1. Create a project at supabase.com.
2. **SQL Editor:** paste in all of `setup.sql` and run it.
3. **Authentication > Users > Add user:** create `person1@local-hub.example` and `person2@local-hub.example`, each with its own long password and "Auto Confirm User" on. These addresses are placeholders. People only ever type their password, so the two passwords must be different.
4. **SQL Editor:** give each login access and a name:
   ```sql
   select hub_add('person1@local-hub.example', 'First name');
   ```
5. **Project Settings > API Keys:** copy the Project URL and the **publishable** key into `config.js`, then push.

To change a password later, run `select hub_password('First name', 'the new password');` in the SQL Editor.

## How access works

The publishable key is meant to be public. It only identifies the project. Every read and write is checked by the database, and only people added with `hub_add` get through. Never put a secret or `service_role` key in this repository.

To remove someone, delete their user under Authentication > Users.
