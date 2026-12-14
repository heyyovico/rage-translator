(function () {
  "use strict";

  /* Launch switch. Flip to true when the same-origin endpoint goes live:
     setup shows the absolute /mcp URL with a copy button instead of the
     pre-launch notice. Nothing else on the page changes. */
  var LIVE = false;
  var ENDPOINT_PATH = "/mcp";

  var tabs = Array.prototype.slice.call(document.querySelectorAll('[role="tab"]'));
  var panels = Array.prototype.slice.call(document.querySelectorAll('[role="tabpanel"]'));
  var toast = document.querySelector(".live");
  var toastTimer;

  function announce(text) {
    if (!toast || !text) return;
    toast.textContent = text;
    toast.classList.add("is-on");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      toast.classList.remove("is-on");
    }, 1900);
  }

  function redraw(panel) {
    if (!panel) return;
    panel.classList.remove("draw");
    void panel.offsetWidth;
    panel.classList.add("draw");
  }

  function select(index, options) {
    options = options || {};
    index = Math.max(0, Math.min(tabs.length - 1, index));
    tabs.forEach(function (tab, i) {
      var active = i === index;
      tab.setAttribute("aria-selected", active ? "true" : "false");
      tab.tabIndex = active ? 0 : -1;
    });
    panels.forEach(function (panel, i) {
      var active = i === index;
      panel.hidden = !active;
      panel.classList.toggle("is-active", active);
    });
    redraw(panels[index]);
    if (options.focus) tabs[index].focus();
    if (!options.silent) {
      try {
        history.replaceState(null, "", "#plate-" + (index + 1));
      } catch (err) {
        /* file:// or sandboxed contexts can refuse; the page still works */
      }
    }
  }

  tabs.forEach(function (tab, i) {
    tab.addEventListener("click", function () {
      select(i);
    });
    tab.addEventListener("keydown", function (event) {
      var next = null;
      switch (event.key) {
        case "ArrowRight":
        case "ArrowDown":
          next = (i + 1) % tabs.length;
          break;
        case "ArrowLeft":
        case "ArrowUp":
          next = (i - 1 + tabs.length) % tabs.length;
          break;
        case "Home":
          next = 0;
          break;
        case "End":
          next = tabs.length - 1;
          break;
        default:
          return;
      }
      event.preventDefault();
      select(next, { focus: true });
    });
  });

  var initial = 0;
  var match = /^#plate-(\d+)$/.exec(window.location.hash);
  if (match) {
    var wanted = parseInt(match[1], 10) - 1;
    if (wanted >= 0 && wanted < tabs.length) initial = wanted;
  }
  select(initial, { silent: true });

  /* Copy controls */
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.top = "-1000px";
      document.body.appendChild(area);
      area.select();
      var ok = false;
      try {
        ok = document.execCommand("copy");
      } catch (err) {
        ok = false;
      }
      document.body.removeChild(area);
      ok ? resolve() : reject(new Error("copy failed"));
    });
  }

  document.addEventListener("click", function (event) {
    var button = event.target.closest("[data-copy-from]");
    if (!button) return;
    var source = document.getElementById(button.getAttribute("data-copy-from"));
    if (!source) return;
    var text = (source.textContent || "").trim();
    if (!text) return;
    var label = button.getAttribute("data-label") || "Copy";
    copyText(text).then(
      function () {
        button.textContent = "Copied";
        button.classList.add("is-copied");
        announce(button.getAttribute("data-copy-note") || "Copied to clipboard");
      },
      function () {
        announce("Copy failed. Select the text and copy it.");
      }
    );
    window.setTimeout(function () {
      button.textContent = label;
      button.classList.remove("is-copied");
    }, 1900);
  });

  /* Launch switch */
  if (LIVE) {
    var endpoint = document.querySelector("[data-endpoint]");
    if (endpoint) endpoint.textContent = window.location.origin + ENDPOINT_PATH;
    document.querySelectorAll("[data-live-only]").forEach(function (node) {
      node.hidden = false;
    });
    document.querySelectorAll("[data-prelaunch-only]").forEach(function (node) {
      node.hidden = true;
    });
  }
})();
