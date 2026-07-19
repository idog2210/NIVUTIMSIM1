# פורמט הגדרת מפה ושטח

## מטרת הפורמט

כל Terrain צריך להגדיר מקור גיאוגרפי יחיד שממנו נוצרים העולם התלת־ממדי, שכבות המפה, ה־walkability וכללי התחקיר. הפורמט המתוכנן הוא JSON עם הפניות לנכסים סטטיים.

## מערכת צירים מחייבת

- יחידה: מטר.
- `+X` מזרח, `-X` מערב.
- `-Z` צפון, `+Z` דרום.
- `+Y` גובה.
- מפה מקורית: צפון למעלה.
- קואורדינטות אינן מוצגות למשתמש.

## דוגמת schema

```json
{
  "schemaVersion": 1,
  "id": "mountain-academy-01",
  "name": "רכס האבן",
  "biome": "mountain",
  "bounds": {
    "minX": -500,
    "maxX": 500,
    "minZ": -500,
    "maxZ": 500,
    "minElevation": -40,
    "maxElevation": 130
  },
  "scaleMetersPerWorldUnit": 1,
  "north": {
    "worldVector": [0, 0, -1],
    "magneticDeclinationDegrees": 4
  },
  "heightField": {
    "type": "image",
    "src": "/terrains/mountain-01/height.webp",
    "width": 1024,
    "height": 1024,
    "encoding": "normalized-16bit",
    "minElevation": -40,
    "maxElevation": 130
  },
  "mapLayers": {
    "topographic": "/terrains/mountain-01/topographic.webp",
    "aerial": "/terrains/mountain-01/aerial.webp",
    "contourIntervalMeters": 10
  },
  "spawn": { "x": -310, "z": 300, "heading": 38 },
  "goal": { "x": 245, "z": -230, "successRadiusMeters": 20 },
  "hostileZones": [],
  "impassableZones": [],
  "trails": [],
  "vegetation": [],
  "landmarks": [],
  "recognitionPoints": [],
  "lighting": {
    "preset": "clear-afternoon",
    "sunAzimuth": 312,
    "sunElevation": 36,
    "exposure": 1.04
  },
  "successRules": {
    "allowReturnToStart": false,
    "failOnHostileEntry": true,
    "failOnImpassableAttempt": false
  }
}
```

## טיפוסי ישויות

### פוליגון סכנה

```json
{
  "id": "hostile-west",
  "label": "שטח עוין מערבי",
  "points": [{ "x": -120, "z": 80 }, { "x": -40, "z": 40 }, { "x": -70, "z": 170 }],
  "visibleOnLayers": ["topographic", "aerial"],
  "visibleInWorld": false,
  "effect": "immediate-failure"
}
```

### שביל

```json
{
  "id": "ridge-trail",
  "widthMeters": 4,
  "points": [{ "x": -480, "z": 365 }, { "x": -155, "z": 205 }],
  "surface": "packed-earth",
  "walkabilityMultiplier": 1
}
```

### עוגן חזותי

```json
{
  "id": "stone-tower",
  "type": "landmark",
  "position": { "x": 92, "z": -88 },
  "asset": "shared/stone-watchtower.glb",
  "mapSymbol": "tower",
  "recognitionRangeMeters": 350
}
```

## המרת מפה לעולם

בהינתן מפה בגודל `width × height`:

```text
worldX = (mapX / width) × (maxX - minX) + minX
worldZ = (mapY / height) × (maxZ - minZ) + minZ
```

המרה הפוכה:

```text
mapX = (worldX - minX) / (maxX - minX) × width
mapY = (worldZ - minZ) / (maxZ - minZ) × height
```

כאשר המפה מוצפנת, יש לבצע inverse rotation לנקודת הלחיצה לפני ההמרה.

## ולידציה בזמן טעינה

- `schemaVersion` נתמך.
- גבולות חיוביים ועקביים.
- start ו־goal בתוך הגבולות.
- כל פוליגון מכיל לפחות שלוש נקודות ואינו self-intersecting.
- קובץ הגובה קיים ומידותיו תואמות.
- כל landmark מפנה לנכס קיים.
- רדיוס הצלחה חיובי.
- סטייה מגנטית בטווח `[-30,30]` אלא אם אושר אחרת.

## המימוש הנוכחי לעומת הפורמט

ה־Vertical Slice מייצר HeightField דטרמיניסטי בקוד ואינו טוען JSON. `MissionConfig` כבר מספק start, goal, successRadius ו־magneticDeclination. המעבר לפורמט המלא ישמור על אותה מערכת צירים ועל פונקציית הגישה `heightAt(x,z)`.
