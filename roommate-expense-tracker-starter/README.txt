Roommate Expense Tracker: a starter app for the database design mission.

This is a plain HTML, CSS and JavaScript web app with no build step or backend server.
Right now, all roommates, expenses and splits live only in memory inside db.js, so refreshing
the page resets your changes.

Files:
- index.html  App layout and the collapsible DB Inspector drawer
- styles.css  Visual styling
- config.js   Put your Supabase Project URL and publishable (anon) key here
- db.js       Data layer (starts with in-memory mock arrays; your AI coding tool replaces this with Supabase)
- app.js      User interface logic, balance calculator and DB Inspector renderer

How to run it:
1. Unzip the folder and open index.html in Chrome (or upload the folder to your AI coding tool).
2. Add an expense or mark a split settled, then refresh the page to see your changes disappear.
3. Follow the mission steps to design your tables in Supabase and replace db.js with real database calls.
4. To publish a live demo link, drag this folder onto Netlify Drop (https://app.netlify.com/drop) or host it in Replit, Lovable, or GitHub Pages.

Everything in this starter is made-up demo data. Use made-up data only and never put secret keys in these files.
