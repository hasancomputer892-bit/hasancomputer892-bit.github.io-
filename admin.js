import { firebaseConfig, adminUids } from "./firebase-config.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js";
import {
  GoogleAuthProvider,
  RecaptchaVerifier,
  getAuth,
  onAuthStateChanged,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";
import {
  doc,
  getDoc,
  getFirestore,
  setDoc
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const panel = $("admin-panel");
const status = $("admin-status");
const login = $("admin-login");
const controls = $("admin-controls");
const settingsEditor = $("admin-settings");
const contentRefPath = ["site", "content"];

function collectDefaultSettings() {
  const keyedValues = (attribute, getValue) => Object.fromEntries(
    [...document.querySelectorAll(`[${attribute}]`)].map((element) => [
      element.getAttribute(attribute),
      getValue(element)
    ])
  );
  const options = Object.fromEntries(
    [...document.querySelectorAll("[data-site-options]")].map((select) => [
      select.dataset.siteOptions,
      [...select.options].map((option) => ({
        value: option.value,
        label: option.textContent
      }))
    ])
  );
  return {
    copy: keyedValues("data-site-copy", (element) => element.textContent),
    links: keyedValues("data-site-link", (element) => element.getAttribute("href")),
    placeholders: keyedValues("data-site-placeholder", (element) => element.placeholder),
    options,
    profile: {
      pictureUrl: $("profile-picture").getAttribute("src"),
      pictureAlt: $("profile-picture").getAttribute("alt")
    }
  };
}

const defaultSettings = collectDefaultSettings();

function validateStringMap(value, reference, label, maxLength) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${label} must be an object.`);
  }
  const expectedKeys = Object.keys(reference).sort();
  if (Object.keys(value).sort().join("\0") !== expectedKeys.join("\0")) {
    throw new Error(`${label} keys do not match the supported website fields.`);
  }
  for (const [key, text] of Object.entries(value)) {
    if (typeof text !== "string" || text.length > maxLength) {
      throw new Error(`${label}.${key} must be text no longer than ${maxLength} characters.`);
    }
  }
}

function validateSettings(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Settings must be a JSON object.");
  }
  for (const section of Object.keys(defaultSettings)) {
    if (!Object.hasOwn(value, section)) throw new Error(`Missing settings section: ${section}.`);
  }
  if (Object.keys(value).sort().join("\0") !== Object.keys(defaultSettings).sort().join("\0")) {
    throw new Error("Only the supported settings sections can be saved.");
  }

  if (!value.profile || typeof value.profile !== "object" || Array.isArray(value.profile)
      || Object.keys(value.profile).sort().join("\0") !== ["pictureAlt", "pictureUrl"].sort().join("\0")) {
    throw new Error("The profile section must contain pictureUrl and pictureAlt.");
  }
  if (typeof value.profile.pictureUrl !== "string"
      || typeof value.profile.pictureAlt !== "string" || value.profile.pictureAlt.length > 500) {
    throw new Error("Profile picture URL and alt text must be valid text.");
  }
  try {
    if (value.profile.pictureUrl.startsWith("data:image/")) {
      if (!/^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+=*$/.test(value.profile.pictureUrl)
          || value.profile.pictureUrl.length > 700000) {
        throw new Error();
      }
    } else {
      const pictureUrl = new URL(value.profile.pictureUrl);
      if (pictureUrl.protocol !== "https:") throw new Error();
    }
  } catch {
    throw new Error("Profile picture must be an HTTPS URL or a supported image smaller than 500 KB.");
  }

  validateStringMap(value.copy, defaultSettings.copy, "copy", 500);
  validateStringMap(value.links, defaultSettings.links, "links", 2048);
  validateStringMap(value.placeholders, defaultSettings.placeholders, "placeholders", 500);
  for (const [key, url] of Object.entries(value.links)) {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      throw new Error(`links.${key} must be a valid HTTPS URL.`);
    }
    if (parsed.protocol !== "https:") throw new Error(`links.${key} must use HTTPS.`);
  }

  if (!value.options || typeof value.options !== "object" || Array.isArray(value.options)
      || Object.keys(value.options).sort().join("\0") !== Object.keys(defaultSettings.options).sort().join("\0")) {
    throw new Error("The options section must contain the supported option lists.");
  }
  for (const [key, originalOptions] of Object.entries(defaultSettings.options)) {
    const changedOptions = value.options[key];
    if (!Array.isArray(changedOptions) || changedOptions.length !== originalOptions.length) {
      throw new Error(`options.${key} must retain its original number of options.`);
    }
    changedOptions.forEach((option, index) => {
      if (!option || typeof option !== "object"
          || option.value !== originalOptions[index].value
          || typeof option.label !== "string"
          || option.label.length > 100) {
        throw new Error(`options.${key}[${index}] may change its label, but not its value.`);
      }
    });
  }
  return value;
}

function migrateSavedSettings(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const migrated = { ...value };
  for (const section of ["copy", "links", "placeholders", "options"]) {
    const savedSection = migrated[section];
    if (!savedSection || typeof savedSection !== "object" || Array.isArray(savedSection)) continue;
    const supportedKeys = new Set(Object.keys(defaultSettings[section]));
    migrated[section] = Object.fromEntries(
      Object.entries(savedSection).filter(([key]) => supportedKeys.has(key))
    );
  }
  if (migrated.copy?.["hero-description"] === "ছোট script outline তৈরি করুন অথবা AI সহায়ক দিয়ে আপনার কাজের জন্য prompt প্রস্তুত করুন।") {
    migrated.copy["hero-description"] = defaultSettings.copy["hero-description"];
  }
  return migrated;
}

function applySettings(value) {
  const settings = validateSettings(migrateSavedSettings(value));
  for (const [key, text] of Object.entries(settings.copy)) {
    const element = document.querySelector(`[data-site-copy="${CSS.escape(key)}"]`);
    if (element) element.textContent = text;
  }
  for (const [key, url] of Object.entries(settings.links)) {
    const element = document.querySelector(`[data-site-link="${CSS.escape(key)}"]`);
    if (element) element.href = url;
  }
  for (const [key, text] of Object.entries(settings.placeholders)) {
    const element = document.querySelector(`[data-site-placeholder="${CSS.escape(key)}"]`);
    if (element) element.placeholder = text;
  }
  for (const [key, options] of Object.entries(settings.options)) {
    const select = document.querySelector(`[data-site-options="${CSS.escape(key)}"]`);
    if (!select) continue;
    select.replaceChildren(...options.map(({ value: optionValue, label }) => {
      const option = document.createElement("option");
      option.value = optionValue;
      option.textContent = label;
      return option;
    }));
  }
  $("profile-picture").src = settings.profile.pictureUrl;
  $("profile-picture").alt = settings.profile.pictureAlt;
  $("admin-profile-picture").value = settings.profile.pictureUrl;
  $("admin-profile-preview").src = settings.profile.pictureUrl;
  document.title = settings.copy["page-title"];
  $("site-link").value = window.location.href.split("#")[0];
}

function setStatus(message) {
  status.textContent = message;
}

function showSettingsEditor(value) {
  settingsEditor.value = JSON.stringify(value, null, 2);
  $("admin-profile-picture").value = value.profile.pictureUrl;
  $("admin-profile-preview").src = value.profile.pictureUrl;
}

function getSettingsFromEditor() {
  let value;
  try {
    value = JSON.parse(settingsEditor.value);
  } catch {
    throw new Error("JSON ফরম্যাট ঠিক নেই।");
  }
  value.profile.pictureUrl = $("admin-profile-picture").value.trim();
  return validateSettings(value);
}

function firebaseIsConfigured() {
  return ["apiKey", "authDomain", "projectId", "appId"].every((key) => {
    const value = firebaseConfig[key];
    return typeof value === "string" && value.length > 0 && !value.startsWith("YOUR_");
  });
}

$("admin-profile-picture").addEventListener("input", () => {
  $("admin-profile-preview").src = $("admin-profile-picture").value.trim();
});

$("admin-profile-file").addEventListener("change", () => {
  const file = $("admin-profile-file").files?.[0];
  if (!file) return;
  if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type)) {
    setStatus("শুধু JPG, PNG, WebP বা GIF ছবি নির্বাচন করুন।");
    $("admin-profile-file").value = "";
    return;
  }
  if (file.size > 500 * 1024) {
    setStatus("ছবিটি 500 KB-এর ছোট হতে হবে।");
    $("admin-profile-file").value = "";
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    $("admin-profile-picture").value = String(reader.result);
    $("admin-profile-preview").src = String(reader.result);
  };
  reader.onerror = () => setStatus("ছবি পড়তে সমস্যা হয়েছে।");
  reader.readAsDataURL(file);
});

$("admin-open").addEventListener("click", () => {
  panel.hidden = false;
  panel.scrollIntoView({ behavior: "smooth", block: "start" });
});
$("admin-close").addEventListener("click", () => { panel.hidden = true; });

if (!firebaseIsConfigured()) {
  setStatus("Admin login চালু করতে firebase-config.js-এ Firebase web config যোগ করুন।");
  for (const id of ["admin-google", "admin-send-code", "admin-verify-code"]) $(id).disabled = true;
} else {
  const app = initializeApp(firebaseConfig);
  const auth = getAuth(app);
  const db = getFirestore(app);
  const contentRef = doc(db, ...contentRefPath);
  let phoneConfirmation = null;
  let recaptchaVerifier = null;

  async function loadSavedSettings() {
    const snapshot = await getDoc(contentRef);
    const savedSettings = snapshot.exists() ? migrateSavedSettings(snapshot.data().settings) : defaultSettings;
    applySettings(savedSettings);
    return savedSettings;
  }

  getDoc(contentRef)
    .then((snapshot) => {
      if (snapshot.exists()) applySettings(snapshot.data().settings);
    })
    .catch((error) => {
      console.error("Could not load website settings:", error);
    });

  $("admin-google").addEventListener("click", async () => {
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
    } catch (error) {
      console.error("Google sign-in failed:", error);
      setStatus(`Google login হয়নি: ${error.message}`);
    }
  });

  $("admin-send-code").addEventListener("click", async () => {
    try {
      if (!recaptchaVerifier) {
        recaptchaVerifier = new RecaptchaVerifier(auth, $("admin-recaptcha"), { size: "invisible" });
      }
      phoneConfirmation = await signInWithPhoneNumber(auth, $("admin-phone").value.trim(), recaptchaVerifier);
      setStatus("SMS OTP পাঠানো হয়েছে। কোড লিখে যাচাই করুন।");
    } catch (error) {
      console.error("Phone sign-in code failed:", error);
      setStatus(`OTP পাঠানো যায়নি: ${error.message}`);
      recaptchaVerifier?.clear();
      recaptchaVerifier = null;
    }
  });

  $("admin-verify-code").addEventListener("click", async () => {
    if (!phoneConfirmation) {
      setStatus("আগে ফোন নম্বর দিয়ে OTP পাঠান।");
      return;
    }
    try {
      await phoneConfirmation.confirm($("admin-code").value.trim());
      phoneConfirmation = null;
    } catch (error) {
      console.error("Phone OTP verification failed:", error);
      setStatus(`OTP যাচাই হয়নি: ${error.message}`);
    }
  });

  $("admin-logout").addEventListener("click", async () => {
    try {
      await signOut(auth);
    } catch (error) {
      console.error("Sign-out failed:", error);
      setStatus(`লগআউট হয়নি: ${error.message}`);
    }
  });

  $("admin-reset").addEventListener("click", async () => {
    try {
      showSettingsEditor(await loadSavedSettings());
      setStatus("সর্বশেষ সংরক্ষিত কনটেন্ট লোড হয়েছে।");
    } catch (error) {
      console.error("Could not reload website settings:", error);
      setStatus(`সেটিংস লোড হয়নি: ${error.message}`);
    }
  });

  $("admin-save").addEventListener("click", async () => {
    const user = auth.currentUser;
    if (!user || !adminUids.includes(user.uid)) {
      setStatus("পরিবর্তন সংরক্ষণের অনুমতি নেই।");
      return;
    }
    try {
      const settings = getSettingsFromEditor();
      await setDoc(contentRef, {
        settings,
        updatedAt: new Date().toISOString(),
        updatedBy: user.uid
      });
      applySettings(settings);
      showSettingsEditor(settings);
      setStatus("ওয়েবসাইটের পরিবর্তন Firestore-এ সংরক্ষিত হয়েছে।");
    } catch (error) {
      console.error("Could not save website settings:", error);
      setStatus(`পরিবর্তন সংরক্ষণ হয়নি: ${error.message}`);
    }
  });

  onAuthStateChanged(auth, async (user) => {
    login.hidden = false;
    controls.hidden = true;
    if (!user) {
      $("admin-identity").textContent = "";
      $("admin-identity").hidden = true;
      $("admin-logout").hidden = true;
      setStatus("Google account অথবা ফোন নম্বর দিয়ে প্রবেশ করুন।");
      return;
    }

    $("admin-logout").hidden = false;
    $("admin-identity").hidden = false;
    $("admin-identity").textContent = `Signed in: ${user.email || user.phoneNumber || user.uid} · UID: ${user.uid}`;
    if (!adminUids.includes(user.uid)) {
      setStatus("এই account admin হিসেবে অনুমোদিত নয়। Firebase Auth UID সেটআপ করে Firebase config ও Firestore Rules-এ যোগ করুন।");
      return;
    }

    try {
      showSettingsEditor(await loadSavedSettings());
      login.hidden = true;
      controls.hidden = false;
      setStatus("Admin হিসেবে প্রবেশ করেছেন।");
    } catch (error) {
      console.error("Could not load admin settings:", error);
      setStatus(`Admin settings লোড হয়নি: ${error.message}`);
    }
  });
}
