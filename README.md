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
3. **Authentication > URL Configuration:** set the Site URL to `https://brookerogersdesign.github.io/LOCAL-ClientPortal/` and add the same address under Redirect URLs.
4. **Authentication > Users > Add user:** create a login for each person, with "Auto Confirm User" on.
5. **SQL Editor:** give each login access, using the email from step 4:
   ```sql
   select hub_add('person@example.com', 'First name');
   ```
6. **Project Settings > API Keys:** copy the Project URL and the **publishable** key into `config.js`, then push.

Anyone can choose their own password from "Forgot or need to set a password?" on the sign-in screen.

## How access works

The publishable key is meant to be public. It only identifies the project. Every read and write is checked by the database, and only people added with `hub_add` get through. Never put a secret or `service_role` key in this repository.

To remove someone, delete their user under Authentication > Users.
