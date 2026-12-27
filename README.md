# HODOGON server monitor

Vérifie toutes les dix minutes environ que les serveurs de HODOGON répondent. En cas de panne, ouvre un fil « Panne » dans
les Issues ; le ferme quand tout répond de nouveau. GitHub envoie un e-mail à chaque fois.

- Contrôler tout de suite : onglet Actions, « Veille », « Run workflow ».
- Personne à prévenir : Settings, Secrets and variables, Actions, Variables, `PREVENIR` = son nom sur GitHub. Obligatoire quand
  le dépôt appartient à une organisation, à qui GitHub ne peut pas écrire.
