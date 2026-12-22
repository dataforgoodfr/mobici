# Import des élu·es

## Principe

1. mobici publie un Google Sheet modèle : [Modèle d'import de mobilisation d'élu.e.s](https://docs.google.com/spreadsheets/d/1DUUBMORZ7fm0k-jshbhVAmOvFee1dLQUWx_GsYO4imU). Il contient un onglet par source (`Députés`, `Sénateurs`…), mis à jour automatiquement, et un onglet `Import`.
2. Une asso qui prépare une interpellation **copie** le Sheet, puis colle dans `Import` les lignes des élu·es qu'elle veut interpeller. Elle peut les corriger, les compléter ou en ajouter à la main.
3. À la création de la mobilisation, elle donne le lien de sa copie, et mobici importe l'onglet `Import` dans `campaign-targets`.

Les cibles sont définies **par campagne** : deux campagnes peuvent viser la même personne avec des canaux ou une description différents.

## Mise à jour des onglets sources

Depuis `data/` :

```sh
uv run download_deputes.py
uv run csv_to_google_sheet.py --csv out/deputes.csv --sheet <id ou URL> --tab Députés
```

- `download_<source>.py` télécharge une source et écrit `out/<source>.csv` au format ci-dessous. Il échoue si les colonnes ne respectent pas ce format.
- `csv_to_google_sheet.py` vide l'onglet `--tab` et le remplace par le contenu du CSV. Il ne touche à aucun autre onglet.
- La clé du compte de service est lue dans `GOOGLE_CREDENTIALS_JSON`. Voir `.env.example`.
- Le workflow `.github/workflows/update-sources.yml` lance ces deux commandes chaque lundi, ou à la demande, pour chaque source de sa matrice. Ajouter une source : écrire `download_<source>.py`, puis ajouter une entrée `source` / `tab` à la matrice.

## Format

**Les 13 premières colonnes** sont les colonnes importées, dans cet ordre, aussi bien dans chaque CSV, dans chaque onglet source que dans l'onglet `Import`. C'est ce qui permet de copier-coller des lignes entières d'un onglet source vers `Import`.

| Colonne | Requis | Contenu |
|---|---|---|
| `externalRef` | oui | Identifiant stable préfixé par la source (`an:PA1008`). Pour une personne ajoutée à la main : `custom:prenom-nom`. Non affiché sur le site. |
| `firstName` | oui | Prénom. |
| `lastName` | oui | Nom. |
| `role` | oui | Accordé : `Député`, `Députée`, `Sénatrice`… |
| `shortDescription` | | Une phrase affichée sous le nom, 140 caractères maximum. |
| `politicalGroup` | | Sigle du groupe (`SOC`). |
| `district` | | `Gironde (4e circ.)`. |
| `area` | | Zone que l'élu·e représente, au format `<pays>-<niveau>:<code>`. Député·e : `fr-circo:` + département tel que l'AN l'écrit + numéro de circo sur 2 chiffres (`fr-circo:33-04`, `fr-circo:2A-01`, `fr-circo:971-02`). Sert au filtre « Autour de moi ». Non affiché sur le site. |
| `tags` | | Mots-clés séparés par `;`. |
| `email` | au moins un canal | Une adresse. |
| `twitter` | | Identifiant, sans `@` ni URL. |
| `instagram` | | Identifiant, sans `@` ni URL. |
| `phone` | | `+33 1 40 63 60 00`. |

**À partir de la 14e colonne**, chaque source ajoute librement les colonnes qui aident à comprendre les lignes. Elles ne sont jamais importées.

Toutes les valeurs sont du texte. Une cellule vide reste vide.

## Onglet `Import`

- La ligne 1 contient les instructions, la ligne 2 l'aide par colonne, la ligne 3 les en-têtes. Les données commencent ligne 4.
- L'import repère l'en-tête en cherchant la ligne dont la colonne A vaut `externalRef`.
- Une ligne est rejetée s'il lui manque un champ requis ou si aucun canal n'est renseigné. Si une ligne est rejetée, rien n'est importé.
- Un nouvel import met à jour les cibles existantes de la campagne (même `externalRef`) et crée les nouvelles.
