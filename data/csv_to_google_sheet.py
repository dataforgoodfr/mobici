# /// script
# dependencies = [
#     "pandas",
#     "gspread",
#     "google-auth",
#     "python-dotenv",
# ]
# ///

import argparse
import json
import os
import re

from dotenv import load_dotenv
import gspread
import pandas as pd

from import_template import check_columns

load_dotenv()

parser = argparse.ArgumentParser(
    description="Envoyer un fichier CSV vers un onglet Google Sheets."
)
parser.add_argument("--csv", required=True, help="Chemin vers le fichier CSV")
parser.add_argument("--sheet", required=True, help="URL ou ID du Google Sheet")
parser.add_argument("--tab", required=True, help="Nom de l'onglet de destination")
args = parser.parse_args()

# Lecture en texte brut pour conserver les zéros initiaux (ex: "04") et les cellules vides
df = pd.read_csv(args.csv, dtype=str, keep_default_na=False)
# Avant toute écriture : un CSV hors modèle ne doit jamais remplacer l'onglet.
check_columns(df)

# Connexion via la variable d'environnement (compatible .env local et secret GitHub Actions)
credentials_json = os.environ.get("GOOGLE_CREDENTIALS_JSON", "").strip()
if not credentials_json:
    raise SystemExit("GOOGLE_CREDENTIALS_JSON est vide ou absente (voir .env.example).")
credentials_dict = json.loads(credentials_json)
gc = gspread.service_account_from_dict(credentials_dict)

# Ouverture par URL ou par ID (44 caractères)
if args.sheet.startswith("http"):
    sh = gc.open_by_url(args.sheet)
elif re.fullmatch(r"[A-Za-z0-9_-]{44}", args.sheet):
    sh = gc.open_by_key(args.sheet)
else:
    raise ValueError("Le paramètre --sheet doit être une URL http(s) ou un ID de 44 caractères.")

# Sélection de l'onglet (création s'il n'existe pas encore)
try:
    worksheet = sh.worksheet(args.tab)
except gspread.WorksheetNotFound:
    worksheet = sh.add_worksheet(
        title=args.tab,
        rows=max(len(df) + 1, 100),
        cols=max(len(df.columns), 26),
    )

# Effacement et remplacement uniquement sur l'onglet ciblé en mode RAW
worksheet.clear()
rows = [df.columns.tolist()] + df.values.tolist()
worksheet.update(rows, value_input_option="RAW")

print(f"{len(df)} lignes écrites dans '{args.tab}' : {worksheet.url}")