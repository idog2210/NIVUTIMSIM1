const { app, BrowserWindow, session, shell } = require('electron');
const path = require('node:path');

app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');

/**
 * שם היישום לצורכי מערכת הקבצים — **לטיני בכוונה**.
 *
 * `productName` העברי גרם ל־Electron ליצור את תיקיית הנתונים תחת
 * ‎%APPDATA%\מצפן השטח‎: נתיב בעברית שקשה להפנות אליו בתמיכה, נשבר בכלי שורת
 * פקודה ישנים, ותלוי בקידוד הקונסולה. השם המוצג למשתמש נשאר עברי (כותרת החלון
 * ותפריט Windows), רק הנתיב לטיני.
 *
 * חייב לרוץ **לפני** app.whenReady, אחרת הנתיב כבר נקבע.
 */
app.setName('MitzpanHaShetach');

// בבנייה הניידת הנתונים נשמרים ליד ה־EXE, כך שהחניך יכול לקחת את הכלי על דיסק־און־קי
// עם הכיול האישי שלו בלי להשאיר שאריות במחשב הכיתה.
const portableDirectory = process.env.PORTABLE_EXECUTABLE_DIR;
if (portableDirectory) {
  app.setPath('userData', path.join(portableDirectory, 'MitzpanHaShetach-data'));
}

/**
 * נעילת מופע יחיד.
 *
 * הרצה כפולה של ה־EXE הנייד — תרחיש שכיח כשמעתיקים קובץ למחשב משותף במעבדת
 * הקורס — פתחה שני חלונות שכותבים לאותה שמירת התקדמות ודורסים זה את זה, כלומר
 * חניך יכול היה לאבד את כיול הצעדים ואת היסטוריית הניסיונות שלו בלי שום סימן.
 */
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

/** רשימת ההיתר לפתיחת קישורים חיצוניים בדפדפן המערכת */
const ALLOWED_EXTERNAL_HOSTS = new Set([
  'polyhaven.com',
  'www.polyhaven.com',
]);

function openExternalIfAllowed(rawUrl) {
  try {
    const url = new URL(rawUrl);
    // רק https, ורק אל מארח שמופיע ברשימה — לא כל כתובת שמתחילה ב־https.
    if (url.protocol === 'https:' && ALLOWED_EXTERNAL_HOSTS.has(url.hostname)) {
      shell.openExternal(url.toString());
    }
  } catch {
    // כתובת פגומה — אין מה לפתוח.
  }
}

/**
 * Content-Security-Policy — **בגרסה הארוזה בלבד**.
 *
 * ‏`script-src 'self'` שובר את ה־preamble של react-refresh ואת ה־HMR בפיתוח,
 * ולכן הכותרת מוחלת רק כשאין שרת פיתוח. `connect-src 'none'` הוא ההצהרה
 * המשמעותית ביותר כאן: המוצר אופליין לחלוטין ואינו אמור לפנות לרשת כלל.
 */
function applyContentSecurityPolicy() {
  if (process.env.VITE_DEV_SERVER_URL) return;
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
          + "img-src 'self' data: blob:; font-src 'self' data:; connect-src 'none'; "
          + "object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
        ],
      },
    });
  });
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1680,
    height: 1020,
    minWidth: 1180,
    minHeight: 720,
    backgroundColor: '#101711',
    autoHideMenuBar: true,
    show: false,
    title: 'מצפן השטח',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  window.once('ready-to-show', () => window.show());
  window.webContents.setWindowOpenHandler(({ url }) => {
    openExternalIfAllowed(url);
    return { action: 'deny' };
  });
  /*
   * חסימת ניווט של החלון הראשי. בלעדיה קישור או הפניה יכלו להוציא את החלון
   * מהאפליקציה אל דף חיצוני, בלי שום דרך לחזור — החלון הזה אינו דפדפן ואין בו
   * כפתור «אחורה».
   */
  window.webContents.on('will-navigate', (event, url) => {
    const target = new URL(url);
    const current = new URL(window.webContents.getURL());
    if (target.origin === current.origin && target.pathname === current.pathname) return;
    event.preventDefault();
    openExternalIfAllowed(url);
  });
  window.webContents.on('before-input-event', (event, input) => {
    if (input.key === 'F11' && input.type === 'keyDown') {
      event.preventDefault();
      window.setFullScreen(!window.isFullScreen());
    }
  });

  const developmentUrl = process.env.VITE_DEV_SERVER_URL;
  if (developmentUrl) window.loadURL(developmentUrl);
  else window.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  return window;
}

if (gotLock) {
  let mainWindow = null;

  // מופע שני — במקום לפתוח חלון נוסף, ממקדים את הקיים ומשחזרים אותו אם מוקטן.
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    app.setAppUserModelId('il.mitzpan.hashetach');
    applyContentSecurityPolicy();
    mainWindow = createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) mainWindow = createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
