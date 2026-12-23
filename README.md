# Meta-feed Kragt Bedrijfswagens

Leest elke nacht de voorraad van kragtbedrijfswagens.nl en schrijft `docs/feed.csv` in het formaat voor Meta Automotive Inventory Ads.

1. Zet deze bestanden in een openbare GitHub-repository, inclusief de map `.github`.
2. Actions > Meta-feed verversen > Run workflow. Daarna staat `docs/feed.csv` er.
3. Settings > Pages > Deploy from a branch > `main` en map `/docs`.
4. De feed-URL is dan `https://bartfrisk.github.io/kragt-meta-feed/feed.csv`.

Prijs excl. btw in de feed? Zet `prijsInclBtw` in `feed.mjs` op `false`.
Mislukt een run, dan blijft de vorige feed staan en krijgt de eigenaar een mail van GitHub.
