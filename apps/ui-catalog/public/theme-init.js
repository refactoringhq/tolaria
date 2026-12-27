(() => {
	try {
		const saved = localStorage.getItem("tolaria-ui-catalog:chrome-theme");
		const dark =
			saved === "dark" ||
			(saved !== "light" &&
				window.matchMedia("(prefers-color-scheme: dark)").matches);
		const theme = dark ? "dark" : "light";
		document.documentElement.dataset.theme = theme;
		document.documentElement.classList.toggle("dark", dark);
	} catch {
		document.documentElement.dataset.theme = "light";
	}
})();
