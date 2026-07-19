# Voies — Guide d'installation

## C'est quoi ?

Une app pour tes trajets de train, qui fonctionne **hors ligne**. Tu m'envoies une capture d'écran de ton trajet dans le chat, je te renvoie un petit texte, tu le colles dans l'app, et elle l'enregistre pour toujours (même sans connexion).

**Important à savoir :** ce n'est pas un fichier `.apk` classique. C'est une "app web" (PWA) qui s'installe depuis Chrome et se comporte ensuite exactement comme une vraie app (icône, plein écran, hors ligne). La limite : le suivi GPS ne fonctionnera de façon fiable que quand l'app est ouverte à l'écran, pas écran éteint en arrière-plan — je te l'avais annoncé, c'est une contrainte du système Android sur ce type d'app.

---

## Étape 1 — Héberger l'app (une seule fois, gratuit)

Une PWA doit être servie en HTTPS pour s'installer correctement. Le plus simple et gratuit : **GitHub Pages**.

1. Va sur [github.com](https://github.com) et connecte-toi (ou crée un compte).
2. Crée un nouveau dépôt (bouton vert "New"), nomme-le par exemple `voies-app`, coche "Public".
3. Une fois créé, clique sur "Add file" → "Upload files", et dépose **tous les fichiers** de ce dossier (`index.html`, `app.js`, `style.css`, `sw.js`, `manifest.json`, et les 4 icônes `.png`).
4. Clique "Commit changes" en bas.
5. Va dans l'onglet **Settings** du dépôt → section **Pages** (dans le menu de gauche) → sous "Source", choisis la branche `main` et le dossier `/ (root)` → Save.
6. Attends 1-2 minutes. Ton app sera accessible à une adresse du type :
   `https://TON-NOM-UTILISATEUR.github.io/voies-app/`

---

## Étape 2 — Installer sur ton Galaxy A14

1. Ouvre **Chrome** sur ton téléphone et va à l'adresse obtenue à l'étape 1.
2. Un bandeau devrait apparaître en bas : "Ajouter Voies à l'écran d'accueil". Sinon : menu ⋮ (3 points en haut à droite) → **"Ajouter à l'écran d'accueil"** → Installer.
3. Une icône "Voies" apparaît sur ton écran d'accueil. Ouvre-la : elle se lance en plein écran, sans barre d'adresse, comme une vraie app.

---

## Étape 3 — Utiliser l'app

1. **Ajouter un trajet :** bouton **+** en bas à droite → une capture d'écran s'ouvre.
2. **M'envoyer la capture** de ton trajet ici dans le chat. Je la lis et je te donne un texte formaté (gares + heures).
3. **Colle ce texte** dans la zone de texte de l'app → un aperçu apparaît automatiquement en dessous.
4. Appuie sur **"Télécharger le trajet"** → petite animation 3D → le trajet est enregistré, **disponible hors ligne** pour toujours (même avion, même zone blanche).
5. Sur l'écran d'accueil, chaque trajet a un interrupteur **Navigation** : active-le pour pouvoir appuyer sur "Suivre le trajet".
6. Dans le suivi : bouton **"Démarrer la navigation"** → l'app demande l'accès à ta position GPS (accepte la permission) → elle affiche ta progression sur le trajet et t'avertit quand tu approches d'une gare avec changement.
7. Pour supprimer un trajet : icône **poubelle** sur sa carte, sur l'écran d'accueil.

---

## Format du texte que je t'enverrai

Un exemple de ce que je te donnerai après lecture de ta capture :

```
Trajet: Enghien → Bruxelles-Nord
08:12 Enghien
08:34 Bruxelles-Midi (changement)
08:41 Bruxelles-Central
08:52 Bruxelles-Nord
```

Tu n'as qu'à copier-coller tel quel, l'app se charge du reste.
