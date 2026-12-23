# Komal Park Apartment – Expense Tracker

## 1. Database (Supabase)
Create a project at supabase.com. Open SQL Editor, paste `schema.sql`, Run.

## 2. Create the two logins
Authentication > Users > Add user (tick "Auto confirm"). The email is the phone number + `@komalpark.app`:
- Main: `<secretary phone>@komalpark.app`
- Test: `<another 10-digit number>@komalpark.app`

Then in Authentication settings, turn OFF "Allow new users to sign up".

## 3. Link logins to data (SQL Editor, use your numbers)
    insert into members select id, 'main' from auth.users where email = '98XXXXXXXX@komalpark.app';
    insert into members select id, 'test' from auth.users where email = '90000XXXXX@komalpark.app';

## 4. Deploy
Put your Project URL and anon key in `config.js`, push to GitHub, import the repo in Vercel
(Framework: Other, no build command).

## 5. First use
Flats tab: add all owners. Settings: assign secretary, set maintenance, transfer fee and opening balance.

## New secretary
Add their user (step 2), link as 'main' (step 3), delete the old user, then change the assigned secretary in Settings.
