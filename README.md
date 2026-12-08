# Onde — expérience de mouvement et de fluide

Une expérience multimédia avec [Three.js](https://threejs.org/) et Vite. Les
changements d’image captés par la caméra sont analysés localement pour estimer
un champ de vitesse, qui entraîne ensuite des milliers de particules lumineuses.
Sans caméra, un courant autonome maintient la scène en mouvement.

## Lancer l’expérience

```sh
npm install
npm run dev
```

Ouvre l’adresse locale indiquée par Vite, puis sélectionne **Activer la caméra**
et autorise son accès. La caméra nécessite une origine sécurisée : `localhost`
en développement ou HTTPS en déploiement. Aucun flux vidéo n’est transmis ni
enregistré. Ajuste la sensibilité pour changer la réaction aux mouvements ;
**Réinitialiser** redistribue les particules.

## Fonctionnement

Le flux vidéo est réduit à une petite image en niveaux de gris. Une estimation
locale du mouvement compare les images successives et produit un champ de
vecteurs ; les particules Three.js suivent ce champ avec une inertie légère.
Cette simulation est une interprétation visuelle de fluide, et non un solveur
physique de Navier–Stokes.

## Vérification et build

```sh
npm run build
npm run preview
```

L’entrée de l’application est `src/main.js` et les styles sont dans
`src/style.css`.
