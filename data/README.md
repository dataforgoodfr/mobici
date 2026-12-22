# data

## Circonscriptions législatives

`build_circos.py` produit `out/circos.geojson` : une feature par circonscription (566, hors Français de l'étranger), en lon/lat (EPSG:4326), avec deux propriétés, `code` (`38-01`, `2A-01`, `971-02`, `977-01`) et `label` (`Isère - 1re circonscription`).

- **Source des tracés** : [contours détaillés des circonscriptions des législatives](https://www.data.gouv.fr/datasets/contours-detailles-des-circonscriptions-des-legislatives/) sur data.gouv.fr, ressource communautaire publiée initialement par Mapotempo (d'après le travail de [Toxicode](https://www.toxicode.fr/circonscriptions)).
- **Découpage** : celui de 2010 (ordonnance n° 2009-935, ratifiée en 2010), en vigueur depuis les législatives de 2012.
- **Relancer** : `cd data && uv run build_circos.py`. Le fichier n'est pas versionné, chacun le reconstruit. Lu par `src/lib/areas.ts` ; le `Dockerfile` le construit.
