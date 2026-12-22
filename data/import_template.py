"""Colonnes importées par mobici (voir IMPORT_SPEC.md).

Chaque CSV source et chaque onglet du Sheet doit commencer par ces colonnes,
dans cet ordre, pour qu'une ligne copiée vers l'onglet `Import` tombe au bon endroit.
"""

IMPORT_COLUMNS = [
    "externalRef",
    "firstName",
    "lastName",
    "role",
    "shortDescription",
    "politicalGroup",
    "district",
    "area",
    "tags",
    "email",
    "twitter",
    "instagram",
    "phone",
]


def check_columns(df):
    """Lève une erreur si les premières colonnes de df ne sont pas IMPORT_COLUMNS."""
    found = list(df.columns[: len(IMPORT_COLUMNS)])
    if found != IMPORT_COLUMNS:
        raise ValueError(
            "Les premières colonnes ne suivent pas le modèle d'import.\n"
            f"  attendu : {IMPORT_COLUMNS}\n"
            f"  trouvé  : {found}"
        )
