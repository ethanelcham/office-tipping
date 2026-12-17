# CH Premier Tipping (office tipping, 2026/27)

Static site for an office Premier League score-tipping competition. Pages: Tips, Results, Table & Stats, Admin.
Data lives in Firebase Realtime Database (anonymous auth + per-player PIN sessions; security rules enforce
own-tips-only and the gameweek lock-in deadline server-side). Points are always calculated in the browser
from tips and results. Fixtures: 2026/27 Premier League (fixturedownload.com feed).

Not affiliated with the Premier League. The Firebase web config in firebase-config.js is public by design.
