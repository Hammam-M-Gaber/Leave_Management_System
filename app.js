// --- CONSTANTS ---
const APP_NAME = 'Leave Request Tracker';
const PAGES = ['login', 'dashboard', 'add', 'records'];

// --- SIGN-IN STATE (falls back to memory if sessionStorage is blocked) ---
let signedInFallback = false;

function isSignedIn() {
  try {
    return sessionStorage.getItem('signedIn') === 'yes';
  } catch (error) {
    return signedInFallback;
  }
}

function setSignedIn(value) {
  signedInFallback = value;
  try {
    if (value) { sessionStorage.setItem('signedIn', 'yes'); }
    else { sessionStorage.removeItem('signedIn'); }
  } catch (error) {
    /* storage unavailable: the in-memory flag above is used instead */
  }
}

// --- DATA STORAGE HELPERS ---
// These can throw (corrupt JSON, storage blocked or full). Callers wrap them in try/catch.
function getStoredRecords() {
  const raw = localStorage.getItem('leaveRecords');
  if (!raw) { return []; }
  const parsed = JSON.parse(raw);
  return Array.isArray(parsed) ? parsed : [];
}

function storeRecord(record) {
  const records = getStoredRecords();
  records.push(record);
  localStorage.setItem('leaveRecords', JSON.stringify(records));
}

// --- VALIDATION HELPER ---
function formIsValid(form, errorBoxId) {
  const box = document.getElementById(errorBoxId);
  const list = box.querySelector('ul');
  list.replaceChildren();

  form.querySelectorAll('[required]').forEach(function (field) {
    const bad = !field.checkValidity();
    field.setAttribute('aria-invalid', String(bad));
    if (bad) {
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.href = '#' + field.id;
      link.textContent = field.validity.customError ? field.validationMessage : field.dataset.error;
      item.appendChild(link);
      list.appendChild(item);
    }
  });

  const hasProblems = list.children.length > 0;
  box.hidden = !hasProblems;
  if (hasProblems) { box.focus(); }
  return !hasProblems;
}

// Error-summary links must focus the field, not change the URL hash
// (the hash is used for page routing).
['login-error-box', 'add-error-box'].forEach(function (id) {
  document.getElementById(id).addEventListener('click', function (event) {
    const link = event.target.closest('a');
    if (!link) { return; }
    event.preventDefault();
    const field = document.getElementById(link.getAttribute('href').slice(1));
    if (field) { field.focus(); }
  });
});

// Skip link: same reason, focus <main> instead of changing the hash
document.querySelector('.skip-link').addEventListener('click', function (event) {
  event.preventDefault();
  document.getElementById('main').focus();
});

// --- NAVIGATION / ROUTING ---
function currentHashPage() {
  return window.location.hash.replace('#', '');
}

// Keep the URL hash in step with the page shown, without adding a history entry
function syncHash(pageId) {
  if (currentHashPage() !== pageId) {
    try {
      history.replaceState(null, '', '#' + pageId);
    } catch (error) {
      /* some sandboxed contexts block replaceState; the page still works */
    }
  }
}

// Change page and create a history entry (so the Back button works)
function goTo(pageId) {
  if (currentHashPage() === pageId) {
    navigateTo(pageId); // hash won't change, so no hashchange event will fire
  } else {
    window.location.hash = pageId; // the hashchange listener calls navigateTo
  }
}

function navigateTo(pageId) {
  const signedIn = isSignedIn();

  // Unknown page -> sensible default
  if (!PAGES.includes(pageId)) { pageId = signedIn ? 'dashboard' : 'login'; }
  // Guard: force login if not signed in
  if (!signedIn && pageId !== 'login') { pageId = 'login'; }
  // Signed-in users have no reason to see the login page
  if (signedIn && pageId === 'login') { pageId = 'dashboard'; }

  syncHash(pageId);

  // Hide all pages
  document.querySelectorAll('.page-section').forEach(function (section) {
    section.hidden = true;
  });

  // Show requested page
  const activePage = document.getElementById('page-' + pageId);
  activePage.hidden = false;

  // Accessibility: move focus to the main heading and update the tab title
  const heading = activePage.querySelector('h1');
  if (heading) {
    heading.focus();
    document.title = heading.textContent + ' - ' + APP_NAME;
  }

  // Header is only visible when signed in; mark the active nav link
  document.getElementById('app-header').hidden = !signedIn;
  document.querySelectorAll('nav .nav-link').forEach(function (link) {
    if (link.dataset.page === pageId) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  });

  // Entering the Add page: clear old messages
  if (pageId === 'add') {
    const status = document.getElementById('add-status');
    status.className = 'info-message';
    status.textContent = '';
    document.getElementById('add-error-box').hidden = true;
  }

  // Entering the Records page: refresh the data
  if (pageId === 'records') {
    loadRecords();
  }
}

// Handle link clicks (Dashboard, Add, Records - in the header and on the dashboard)
document.querySelectorAll('.nav-link').forEach(function (link) {
  link.addEventListener('click', function (event) {
    event.preventDefault();
    goTo(this.dataset.page);
  });
});

// Browser Back/Forward buttons and manual hash edits
window.addEventListener('hashchange', function () {
  const page = currentHashPage();
  if (PAGES.includes(page)) { navigateTo(page); }
});

// Handle Sign Out
document.getElementById('sign-out-btn').addEventListener('click', function (event) {
  event.preventDefault();
  setSignedIn(false);
  goTo('login');
});

// --- LOGIN LOGIC ---
const loginForm = document.getElementById('login-form');
let signingIn = false;

loginForm.addEventListener('submit', function (event) {
  event.preventDefault();
  if (signingIn) { return; } // ignore double submits
  if (!formIsValid(loginForm, 'login-error-box')) { return; }

  signingIn = true;
  document.getElementById('login-status').textContent = 'Signing in...';
  setTimeout(function () {
    signingIn = false;
    setSignedIn(true);
    document.getElementById('login-status').textContent = '';
    loginForm.reset();
    goTo('dashboard');
  }, 800);
});

// --- ADD REQUEST LOGIC ---
const leaveForm = document.getElementById('leave-form');
leaveForm.addEventListener('submit', function (event) {
  event.preventDefault();
  const status = document.getElementById('add-status');
  status.className = 'info-message';
  status.textContent = '';

  const end = leaveForm.elements.endDate;
  end.setCustomValidity(
    end.value && end.value < leaveForm.elements.startDate.value
      ? 'The last day cannot be before the first day.'
      : ''
  );

  if (!formIsValid(leaveForm, 'add-error-box')) { return; }

  const record = Object.fromEntries(new FormData(leaveForm));
  record.fullName = record.fullName.trim();

  try {
    storeRecord(record);
    status.className = 'success-message';
    status.textContent = 'Request for ' + record.fullName + ' was saved.';
    leaveForm.reset();
    leaveForm.elements.fullName.focus();
  } catch (error) {
    status.className = 'error-summary';
    status.textContent = 'Error: the request could not be saved. Your browser storage may be full or unavailable.';
  }
});

// --- RECORDS LOGIC ---
let allRecords = [];
const tableBody = document.getElementById('table-body');
const searchInput = document.getElementById('search');
const recordsStatus = document.getElementById('records-status');

function showRecords() {
  const searchText = searchInput.value.trim().toLowerCase();
  const shown = allRecords.filter(function (record) {
    return String(record.fullName || '').toLowerCase().includes(searchText);
  });

  tableBody.innerHTML = shown.length ? '' : '<tr><td colspan="7">No requests found.</td></tr>';

  shown.forEach(function (record) {
    const row = tableBody.insertRow();
    [record.fullName, record.department, record.leaveType, record.startDate, record.endDate, record.priority, record.note || '']
      .forEach(function (text) {
        row.insertCell().textContent = text == null ? '' : text;
      });
  });

  recordsStatus.className = 'info-message';
  recordsStatus.textContent = 'Showing ' + shown.length + ' of ' + allRecords.length + ' requests.';
}

function loadRecords() {
  try {
    allRecords = getStoredRecords().sort(function (a, b) {
      return String(a.startDate || '').localeCompare(String(b.startDate || ''));
    });
    showRecords();
  } catch (error) {
    tableBody.innerHTML = '';
    recordsStatus.className = 'error-summary';
    recordsStatus.textContent = 'Error: could not load the requests.';
  }
}

searchInput.addEventListener('input', showRecords);

// --- START THE APP ---
// Use the page named in the URL hash (e.g. #records) if it is a real page;
// otherwise start at the dashboard (signed in) or login (signed out).
const hashPage = currentHashPage();
navigateTo(PAGES.includes(hashPage) ? hashPage : (isSignedIn() ? 'dashboard' : 'login'));
