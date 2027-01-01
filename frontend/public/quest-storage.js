// Local-first practice progress provider. No requests are sent to the unimplemented
// /api/v1/quest endpoint. Replace this provider when that contract is available.
(function () {
  "use strict";
  const BASE = "learnsphere.treasurequest.practice.v2";
  const id = new URLSearchParams(location.search).get("student");
  const key = id && /^[0-9a-f-]{36}$/i.test(id) ? BASE + ":" + id : BASE;
  window.QuestProgressStore = {
    key,
    load() {
      return JSON.parse(localStorage.getItem(key) || "null");
    },
    save(storage, progress) {
      // Keep detailed game history and the simple future API payload together.
      localStorage.setItem(key, JSON.stringify({ ...storage, progress }));
    },
  };
})();
