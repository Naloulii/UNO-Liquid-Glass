# UNO Liquid Glass

Jeu de **UNO multijoueur en ligne** au style **Apple Liquid Glass** (mode clair & sombre, halo aurora dynamique selon la couleur active), propulsé par **GitHub Pages** (frontend) et **Render** (serveur Socket.IO temps réel).

## Fonctionnalités

- **Design Apple Liquid Glass** : cartes en verre translucide avec reflets spéculaires, mode clair (Perle & Cristal) et mode sombre (Obsidienne & Saphir), halo directionnel animé selon la couleur active (rouge, bleu, vert, jaune).
- **Multijoueur en ligne (nombre de joueurs illimité)** : salons privés par code à 6 caractères, lien d'invitation direct (`?room=XXXXXX`), ajout/retrait de bots dans le salon d'attente, **mode Équipes (2 à 4 équipes avec répartition interactive et placement alterné)**, reconnexion automatique, chat en direct et scores cumulés sur plusieurs manches.
- **Mode Solo vs IA** : jouez immédiatement contre 1 à 3 bots intelligents directement dans le navigateur.
- **Règles UNO complètes** : paquet officiel de 108 cartes, Passer, Inverser (agit comme Passer à 2 joueurs), `+2` / `+4` cumulables (option activable), Joker couleur, **UNO !** et **Contre-UNO !** (+2 cartes si un joueur oublie).
- **Audio synthétisé Web Audio API** : sons de cartes et de verre désactivables.

## Lancer en local

```bash
npm install
npm start
```

Ouvrez ensuite `http://localhost:3000`.

## Hébergement GitHub Pages + Render

- **Frontend (GitHub Pages)** : `https://naloulii.github.io/UNO-Liquid-Glass/`
- **Backend (Render)** : `https://uno-liquid-glass.onrender.com` (déployable en un clic via `render.yaml`).

Vous pouvez surcharger l'URL du serveur backend à tout moment via `?server=https://votre-serveur.onrender.com`.
