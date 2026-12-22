# /// script
# dependencies = [
#     "requests",
#     "pandas",
# ]
# ///

import argparse
import re
from pathlib import Path

import pandas as pd
import requests

from import_template import IMPORT_COLUMNS, check_columns

URL_TRIC = "https://parlement.tricoteuses.fr"

MAP_DEPARTEMENT = {
    "01": "Ain",
    "02": "Aisne",
    "03": "Allier",
    "04": "Alpes-de-Haute-Provence",
    "05": "Hautes-Alpes",
    "06": "Alpes-Maritimes",
    "07": "Ardèche",
    "08": "Ardennes",
    "09": "Ariège",
    "10": "Aube",
    "11": "Aude",
    "12": "Aveyron",
    "13": "Bouches-du-Rhône",
    "14": "Calvados",
    "15": "Cantal",
    "16": "Charente",
    "17": "Charente-Maritime",
    "18": "Cher",
    "19": "Corrèze",
    "21": "Côte-d'Or",
    "22": "Côtes-d'Armor",
    "23": "Creuse",
    "24": "Dordogne",
    "25": "Doubs",
    "26": "Drôme",
    "27": "Eure",
    "28": "Eure-et-Loir",
    "29": "Finistère",
    "2A": "Corse-du-Sud",
    "2B": "Haute-Corse",
    "30": "Gard",
    "31": "Haute-Garonne",
    "32": "Gers",
    "33": "Gironde",
    "34": "Hérault",
    "35": "Ille-et-Vilaine",
    "36": "Indre",
    "37": "Indre-et-Loire",
    "38": "Isère",
    "39": "Jura",
    "40": "Landes",
    "41": "Loir-et-Cher",
    "42": "Loire",
    "43": "Haute-Loire",
    "44": "Loire-Atlantique",
    "45": "Loiret",
    "46": "Lot",
    "47": "Lot-et-Garonne",
    "48": "Lozère",
    "49": "Maine-et-Loire",
    "50": "Manche",
    "51": "Marne",
    "52": "Haute-Marne",
    "53": "Mayenne",
    "54": "Meurthe-et-Moselle",
    "55": "Meuse",
    "56": "Morbihan",
    "57": "Moselle",
    "58": "Nièvre",
    "59": "Nord",
    "60": "Oise",
    "61": "Orne",
    "62": "Pas-de-Calais",
    "63": "Puy-de-Dôme",
    "64": "Pyrénées-Atlantiques",
    "65": "Hautes-Pyrénées",
    "66": "Pyrénées-Orientales",
    "67": "Bas-Rhin",
    "68": "Haut-Rhin",
    "69": "Rhône",
    "70": "Haute-Saône",
    "71": "Saône-et-Loire",
    "72": "Sarthe",
    "73": "Savoie",
    "74": "Haute-Savoie",
    "75": "Paris",
    "76": "Seine-Maritime",
    "77": "Seine-et-Marne",
    "78": "Yvelines",
    "79": "Deux-Sèvres",
    "80": "Somme",
    "81": "Tarn",
    "82": "Tarn-et-Garonne",
    "83": "Var",
    "84": "Vaucluse",
    "85": "Vendée",
    "86": "Vienne",
    "87": "Haute-Vienne",
    "88": "Vosges",
    "89": "Yonne",
    "90": "Territoire de Belfort",
    "91": "Essonne",
    "92": "Hauts-de-Seine",
    "93": "Seine-Saint-Denis",
    "94": "Val-de-Marne",
    "95": "Val-d'Oise",
    "971": "Guadeloupe",
    "972": "Martinique",
    "973": "Guyane",
    "974": "La Réunion",
    "975": "Saint-Pierre-et-Miquelon",
    "976": "Mayotte",
    "977": "Saint-Barthélemy",
    "978": "Saint-Martin",
    "986": "Wallis-et-Futuna",
    "987": "Polynésie française",
    "988": "Nouvelle-Calédonie",
    "99": "Français établis hors de France",
}

# Colonnes d'aide, après les 13 colonnes importées : jamais importées par mobici.
EXTRA_COLS = [
    "groupe",
    "departement",
    "circonscription",
    "autres_emails",
    "telephone",
    "bluesky",
    "facebook",
    "linkedin",
    "site_web",
]

ACTEURS_PER_PAGE = 600
CONTACTS_PER_PAGE = 10000

# Adresse officielle bien formée : exclut les valeurs corrompues de la source
# (ex. "/in/prenom.nom@assemblee-nationale.fr").
AN_EMAIL = re.compile(r"^[^@\s/]+@assemblee-nationale\.fr$", re.IGNORECASE)
# Identifiant Twitter/X ou Instagram valide ; tout le reste est vidé.
HANDLE = re.compile(r"^[A-Za-z0-9_.]+$")


def fetch(path, per_page, **params):
    res = requests.get(
        f"{URL_TRIC}/{path}", params={"perPage": per_page, **params}, timeout=60
    )
    res.raise_for_status()
    data = res.json()["data"]
    # Pas de pagination : une page pleine veut dire que des lignes manquent.
    if len(data) >= per_page:
        raise RuntimeError(f"{path} : page pleine ({per_page}), augmenter perPage.")
    return data


def clean_handle(value):
    """Réduit une URL ou un @handle à l'identifiant seul ; vide si ce n'en est pas un."""
    if pd.isna(value):
        return ""
    v = str(value).strip().lstrip("@")  # la source contient aussi "@x.com/..."
    v = re.sub(
        r"^(https?://)?(www\.)?(twitter\.com|x\.com|instagram\.com)/", "", v, flags=re.I
    )
    v = re.split(r"[/?#]", v, maxsplit=1)[0].lstrip("@")
    return v if HANDLE.fullmatch(v) else ""


parser = argparse.ArgumentParser(description="Exporte les députés actifs au format d'import.")
parser.add_argument("--output", default="out/deputes.csv", help="CSV de sortie")
args = parser.parse_args()

# 1. Députés actifs
deputes = pd.json_normalize(
    fetch("v2/acteurs", ACTEURS_PER_PAGE, chambre="AN", actif="true")
)
deputes = deputes.rename(
    columns={
        "uid": "id",
        "groupeParlementaire.libelle": "groupe",
        "groupeParlementaire.libelleAbrege": "groupeAbrev",
        "circonscription.numCirco": "circo",
        "circonscription.numDepartement": "dep",
    }
)
deputes = deputes.dropna(subset=["circo"])[
    ["id", "civ", "nom", "prenom", "groupe", "groupeAbrev", "circo", "dep", "compteBluesky"]
]

# 2. Contacts électroniques (tous les acteurs, Sénat compris : filtrés par la jointure)
contacts = pd.json_normalize(fetch("adressesElectroniques/json", CONTACTS_PER_PAGE))
contacts = contacts.dropna(subset=["valElec"])
contacts = contacts.rename(columns={"acteurRefUid": "id", "valElec": "valeur"})[
    ["uid", "id", "typeLibelle", "valeur"]
]
contacts["valeur"] = contacts["valeur"].astype(str).str.strip()
# Sur (id, valeur) : une adresse partagée par plusieurs députés reste chez chacun.
contacts = contacts.drop_duplicates(subset=["id", "valeur"])

# Une seule adresse officielle par député dans `email`, toutes les autres dans `autres_emails`.
is_mail = contacts["typeLibelle"] == "Mèl"
is_an_email = is_mail & contacts["valeur"].str.match(AN_EMAIL)
is_first_an = is_an_email & ~contacts[is_an_email].duplicated(subset=["id"]).reindex(
    contacts.index, fill_value=False
)
contacts.loc[is_mail, "typeLibelle"] = "Autres_emails"
contacts.loc[is_first_an, "typeLibelle"] = "Email_officiel"

# 3. Pivot en format large (1 ligne par député)
contacts_pivot = contacts.pivot_table(
    index="id",
    columns="typeLibelle",
    values="valeur",
    aggfunc=lambda x: "; ".join(x.astype(str)),
).reset_index()
contacts_pivot.columns.name = None
contacts_pivot = contacts_pivot.drop(
    columns=["Url sénateur", "Télécopie"], errors="ignore"
)

# 4. Fusion et mise en forme
df = deputes.merge(contacts_pivot, on="id", how="left")
df["externalRef"] = "an:" + df["id"].astype(str).str.strip()
if df["externalRef"].duplicated().any():
    raise ValueError("Doublons détectés dans externalRef.")

df["role"] = df["civ"].map({"Mme": "Députée"}).fillna("Député")
df["shortDescription"] = ""
df["tags"] = ""
df["phone"] = ""  # pas encore rempli : le numéro reste dans `telephone`

# Les clés de gauche sont les `typeLibelle` exacts de l'API (accents et casse compris).
df = df.rename(
    columns={
        "prenom": "firstName",
        "nom": "lastName",
        "groupeAbrev": "politicalGroup",
        "Email_officiel": "email",
        "Twitter": "twitter",
        "Instagram": "instagram",
        "dep": "departement",
        "circo": "circonscription",
        "Autres_emails": "autres_emails",
        "Téléphone": "telephone",
        "compteBluesky": "bluesky",
        "Facebook": "facebook",
        "Linkedin": "linkedin",
        "Site internet": "site_web",
    }
)

# L'API peut renvoyer des nombres (33.0, 4.0) : tout repasse en texte.
df["departement"] = (
    df["departement"]
    .astype("string")
    .str.strip()
    .str.replace(r"\.0$", "", regex=True)
    .str.zfill(2)
)
circ_int = pd.to_numeric(df["circonscription"], errors="coerce").astype("Int64")
df["circonscription"] = circ_int.astype("string").str.zfill(2)

unknown = sorted(set(df["departement"]) - set(MAP_DEPARTEMENT))
if unknown:
    raise ValueError(f"Départements absents de MAP_DEPARTEMENT : {unknown}")

dept_names = df["departement"].map(MAP_DEPARTEMENT)
suffix = circ_int.map(lambda n: "1re" if n == 1 else f"{int(n)}e")
df["district"] = dept_names + " (" + suffix + " circ.)"
df["area"] = "fr-circo:" + df["departement"] + "-" + df["circonscription"]

for col in ["twitter", "instagram"]:
    df[col] = df.get(col, pd.Series(dtype="string")).map(clean_handle)

final_df = df.reindex(columns=IMPORT_COLUMNS + EXTRA_COLS).astype("string").fillna("")
check_columns(final_df)

# 5. Export CSV
output_path = Path(args.output)
output_path.parent.mkdir(parents=True, exist_ok=True)
final_df.to_csv(output_path, index=False, encoding="utf-8")
print(f"Exporté : {output_path} ({len(final_df)} lignes)")
