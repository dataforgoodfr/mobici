# /// script
# dependencies = [
#     "requests",
#     "geopandas",
#     "shapely"
# ]
# ///

import requests
import geopandas as gpd
from shapely.geometry import Polygon, MultiPolygon
from shapely import maximum_inscribed_circle, make_valid
from shapely import coverage_clean
from shapely.geometry.base import BaseGeometry
import math
from pathlib import Path
from shapely.geometry import Point

# === 1. import map from data.gouv.fr, the map has been initially published by Mapotempo
    #the map is built on top of a project carried out by Toxicode https://www.toxicode.fr/circonscriptions
    #The initial ressource on data.gouv is not available anymore, it has been shared by opendatarchives via the community ressources tab
    #The map has been compared with the INSEE map, a trusted source, for validation.

server_mapo = "https://www.data.gouv.fr/api/1/datasets/r/e10a9c44-e122-4b35-8bca-25f87d953d25"
response_mapo = requests.get(server_mapo)
response_mapo.raise_for_status()
# === 2. convert response to geodataframe
gdf_mapo = gpd.read_file(response_mapo.content)

# === 3. group polygons by REF (circo). as_index=False to keep REF as a column of the geodataframe
gdf_mapo = gdf_mapo.dissolve(by="REF", as_index=False)

# === 4. convert to EPSG:2154 (RGF93/Lambert-93, official projection for Metropolitan France), gdf_mapo is initially in ESPG:4326)
gdf_mapo_2154 = gdf_mapo.to_crs(epsg=2154)

# == 5. Polygons repairs
    #function to repair polygons
def repair_polygonal(geom: BaseGeometry) -> BaseGeometry:
    """make_valid, then keep only the polygonal parts of the result."""
    if geom.is_valid:
        return geom

    fixed = make_valid(geom)

    if fixed.geom_type == "GeometryCollection":
        parts = [g for g in fixed.geoms if g.geom_type in ("Polygon", "MultiPolygon")]
        if not parts:
            raise ValueError("repair produced no polygonal geometry")
        fixed = parts[0] if len(parts) == 1 else MultiPolygon(
            [p for g in parts for p in (g.geoms if g.geom_type == "MultiPolygon" else [g])]
        )
    if fixed.is_empty:
        raise ValueError("repair produced an empty geometry")
    return fixed

AREA_TOLERANCE = 2e-9       # relative, this tolerance has been chosen by increasing progressively the value proposed by the source (1e-9)

def repair_with_area_check(geom: BaseGeometry, tol: float = AREA_TOLERANCE):
    before = geom.area
    fixed = repair_polygonal(geom)
    after = fixed.area

    if before > 0:
        drift = abs(after - before) / before
        if drift > tol:
            raise ValueError(
                f"repair changed area by {drift:.2%} "
                f"({before:.6f} -> {after:.6f})"
            )
    return fixed

    #check if some geometries are unvalid
geo_errors = gdf_mapo_2154.geometry.is_valid_reason()[gdf_mapo_2154.geometry.is_valid_reason() != "Valid Geometry"]

if not geo_errors.empty :
    gdf_mapo_2154.geometry = gdf_mapo_2154.geometry.apply(repair_with_area_check)


# === 6. map coverage repairs (close gaps and resolve overlaps)
    # === a. function to return max diameter of circles contained by gaps

def max_gap_width(gdf: gpd.GeoDataFrame) -> int:
        # i. Merge all polygons into one
    dissolved = gdf.union_all()

        # ii. Extract interior holes as individual Polygons
    gaps = []
    geoms = [dissolved] if dissolved.geom_type == "Polygon" else dissolved.geoms

    for poly in geoms:
        for interior in poly.interiors:
            gaps.append(Polygon(interior))

    gaps_gdf = gpd.GeoDataFrame(geometry=gaps, crs=gdf.crs)

        # iii. Calculate max width of the gaps
    if not gaps_gdf.empty:
        gaps_gdf["max_width"] = gaps_gdf.geometry.apply(
            lambda geom: maximum_inscribed_circle(geom).length * 2
        )
        max_gap_width = gaps_gdf["max_width"].max()
    else:
        max_gap_width = 0.0
        #round up the value
    return math.ceil(max_gap_width)

    # === b. maximum gap

max_gap = max_gap_width(gdf_mapo_2154)

    # === d. repair coverage (starting with the overlaps)

gdf_mapo_2154_clean_step1 = gdf_mapo_2154.copy()
        #we use a snappping_distance 2.0 (avoid over simplify the edges) and a gap_width=0.0
        # this step will resolve overlaps without touching the gaps 
gdf_mapo_2154_clean_step1.geometry = coverage_clean(
    gdf_mapo_2154_clean_step1.geometry.values,
    gap_width=0.0,
    snapping_distance=2.0,
    merge_strategy="longest_border"
)

        #we use the max gap width to correct close all the gaps
gdf_mapo_2154_clean = gdf_mapo_2154_clean_step1.copy()
gdf_mapo_2154_clean.geometry = coverage_clean (
    gdf_mapo_2154_clean.geometry.values,
    gap_width=max_gap,
    snapping_distance=2.0,
    merge_strategy="longest_border"
)

        #check if coverage is valid, end script if not
assert gdf_mapo_2154_clean.is_valid_coverage(),"Error : The coverage of the geometry could not be repaired"

# === 7. Simplify map
gdf_mapo_2154_simplified = gdf_mapo_2154_clean.copy()
    # tolerance = 150 has been chosen to respect constraint max fle size of final file of 8Mb
gdf_mapo_2154_simplified.geometry = gdf_mapo_2154_simplified.geometry.simplify_coverage(tolerance=150)



# === 8. Add the attributes of the circonscriptions

    # merge Saint-Barthelemy (978) and Saint Martin (977) rows; only 977-01 is kept
merged = gdf_mapo_2154_simplified.query("REF in ('977-01','978-01')").dissolve(aggfunc="first", as_index=False)
        # filter out the merged rows
remain = gdf_mapo_2154_simplified.query("REF not in ('977-01','978-01')")
        #concat merged and remain
gdf_mapo_2154_merged = gpd.GeoDataFrame(gpd.pd.concat([remain,merged],ignore_index = True),crs=gdf_mapo_2154_simplified.crs)

    # add the departement names
DEPARTEMENTS = {
    "01": "Ain", "02": "Aisne", "03": "Allier", "04": "Alpes-de-Haute-Provence",
    "05": "Hautes-Alpes", "06": "Alpes-Maritimes", "07": "Ardèche", "08": "Ardennes",
    "09": "Ariège", "10": "Aube", "11": "Aude", "12": "Aveyron",
    "13": "Bouches-du-Rhône", "14": "Calvados", "15": "Cantal", "16": "Charente",
    "17": "Charente-Maritime", "18": "Cher", "19": "Corrèze", "2A": "Corse-du-Sud",
    "2B": "Haute-Corse", "21": "Côte-d'Or", "22": "Côtes-d'Armor", "23": "Creuse",
    "24": "Dordogne", "25": "Doubs", "26": "Drôme", "27": "Eure",
    "28": "Eure-et-Loir", "29": "Finistère", "30": "Gard", "31": "Haute-Garonne",
    "32": "Gers", "33": "Gironde", "34": "Hérault", "35": "Ille-et-Vilaine",
    "36": "Indre", "37": "Indre-et-Loire", "38": "Isère", "39": "Jura",
    "40": "Landes", "41": "Loir-et-Cher", "42": "Loire", "43": "Haute-Loire",
    "44": "Loire-Atlantique", "45": "Loiret", "46": "Lot", "47": "Lot-et-Garonne",
    "48": "Lozère", "49": "Maine-et-Loire", "50": "Manche", "51": "Marne",
    "52": "Haute-Marne", "53": "Mayenne", "54": "Meurthe-et-Moselle", "55": "Meuse",
    "56": "Morbihan", "57": "Moselle", "58": "Nièvre", "59": "Nord",
    "60": "Oise", "61": "Orne", "62": "Pas-de-Calais", "63": "Puy-de-Dôme",
    "64": "Pyrénées-Atlantiques", "65": "Hautes-Pyrénées", "66": "Pyrénées-Orientales", "67": "Bas-Rhin",
    "68": "Haut-Rhin", "69": "Rhône", "70": "Haute-Saône", "71": "Saône-et-Loire",
    "72": "Sarthe", "73": "Savoie", "74": "Haute-Savoie", "75": "Paris",
    "76": "Seine-Maritime", "77": "Seine-et-Marne", "78": "Yvelines", "79": "Deux-Sèvres",
    "80": "Somme", "81": "Tarn", "82": "Tarn-et-Garonne", "83": "Var",
    "84": "Vaucluse", "85": "Vendée", "86": "Vienne", "87": "Haute-Vienne",
    "88": "Vosges", "89": "Yonne", "90": "Territoire de Belfort", "91": "Essonne",
    "92": "Hauts-de-Seine", "93": "Seine-Saint-Denis", "94": "Val-de-Marne", "95": "Val-d'Oise",
    "971": "Guadeloupe", "972": "Martinique", "973": "Guyane", "974": "La Réunion",
    "975": "Saint-Pierre-et-Miquelon", "976": "Mayotte", "977": "Saint-Barthélemy et Saint-Martin",
    "986": "Wallis-et-Futuna", "987": "Polynésie française", "988": "Nouvelle-Calédonie",
}
    #create in the code_dpt dimension
gdf_mapo_2154_merged["code_dpt"] = gdf_mapo_2154_merged["REF"].str.split("-").str[0]
    #remove leading zeros to have a 2 digits format
gdf_mapo_2154_merged["code_dpt"] = gdf_mapo_2154_merged["code_dpt"].str.lstrip("0").str.zfill(2)
    #create the num_circ dimension
gdf_mapo_2154_merged["num_circ"] = gdf_mapo_2154_merged["REF"].str.split("-").str[1]
    #create the label dimennsion
def ordinal(n: int) -> str:
    return "1re" if n == 1 else f"{n}e"
dpt = gdf_mapo_2154_merged["code_dpt"]
num = gdf_mapo_2154_merged["num_circ"].astype(int)
unique = dpt.map(dpt.value_counts()) == 1  # Lozère, Creuse, Saint-Pierre-et-Miquelon…
gdf_mapo_2154_merged["label"] = [
    f"{DEPARTEMENTS[d]} - " + ("circonscription unique" if u else f"{ordinal(n)} circonscription")
    for d, n, u in zip(dpt, num, unique)
]
    #select REF (changed to code) label and geometry columns
        #create code column
gdf_mapo_2154_merged["code"] = gdf_mapo_2154_merged["code_dpt"] + "-" + gdf_mapo_2154_merged["num_circ"]
gdf_mapo_2154_final = gdf_mapo_2154_merged[["code", "label", "geometry"]]

# === 9. Convert back to ESPG:4326
gdf_final_4326 = gdf_mapo_2154_final.to_crs(epsg = 4326)

# === 10. checks before writing file
    # Data quality
assert len(gdf_final_4326) == 566, f"{len(gdf_final_4326)} circos, should be 566"
assert gdf_final_4326["code"].is_unique, "duplicates in code column"
assert gdf_final_4326["code"].str.fullmatch(r"(\d{2}|2[AB]|9\d{2})-\d{2}").all(), "code does not respect format"
assert gdf_final_4326["label"].notna().all(), "mising label (failed match with departements ?)"
    # Geometry validity, checked on the final geometries (after simplification and reprojection)
invalid = gdf_final_4326[~gdf_final_4326.is_valid]
assert invalid.empty, f"invalid geometries: {dict(zip(invalid['code'], invalid.is_valid_reason()))}"
assert not gdf_final_4326.is_empty.any(), "empty geometries"
    # Precision of map
CHECKS = {
    (5.7245, 45.1885): "38-01",    # Grenoble, mairie
    (166.46471033929353, -22.225926327925777): "988-02", #limite entre la 1ière et 2ième circo à Nouméa
    (2.3789859091774375,48.884478285935394) : "75-16", #limite entre la 16iem et 17ieme circo
    (2.3184, 48.8617): "75-02",    # Paris, Palais Bourbon
    (8.7369, 41.9192): "2A-01",    # Ajaccio
    (-61.5333, 16.2411): "971-01", # Pointe-à-Pitre
    (-62.8508, 17.8962): "977-01", # Gustavia
}
for (lon, lat), expected in CHECKS.items():
    found = gdf_final_4326[gdf_final_4326.contains(Point(lon, lat))]["code"].tolist()
    assert found == [expected], f"({lon}, {lat}) -> {found}, attendu {expected}"

# === 11. Save to geoJSON
OUT = Path(__file__).parent / "out" / "circos.geojson"
OUT.parent.mkdir(exist_ok=True)
gdf_final_4326.to_file(OUT, driver="GeoJSON")