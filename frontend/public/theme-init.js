try {
  document.documentElement.dataset.theme =
    localStorage.getItem("typethock.theme.v2") === "forest" ? "forest" : "sage";
} catch {
  document.documentElement.dataset.theme = "sage";
}
