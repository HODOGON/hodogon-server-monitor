# HODOGON server monitor

Vérifie toutes les dix minutes environ que les serveurs de HODOGON répondent. En cas de panne, ouvre un fil « Panne » dans
les Issues ; le ferme quand tout répond de nouveau. GitHub envoie un e-mail à chaque fois.

- Contrôler tout de suite : onglet Actions, « Veille », « Run workflow ». Le même bouton relance les contrôles s'ils se sont arrêtés.
- « Relais » : attend dix minutes, puis lance le contrôle et le relais suivant. L'attente est réglée dans Settings, Environments,
  `dix-minutes`. Tout arrêter : désactiver « Relais », puis « Veille ».
- Personne à prévenir : Settings, Secrets and variables, Actions, Variables, `PREVENIR` = son nom sur GitHub. Obligatoire quand
  le dépôt appartient à une organisation, à qui GitHub ne peut pas écrire.
- « caché » dans le journal : la protection anti-robots de Cloudflare arrête GitHub avant ce serveur. Une panne de Cloudflare ou
  de l'adresse se voit, une panne du serveur seul ne se voit pas.
