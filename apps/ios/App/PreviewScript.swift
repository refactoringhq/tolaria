enum PreviewScript {
    static let page = """
    <!doctype html><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'none';
    style-src 'unsafe-inline'; img-src blob:; connect-src 'none'; base-uri 'none'; form-action 'none'">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <style>
    body { margin: 0; font: 24px serif; }
    #art { display: inline-block; vertical-align: top; padding: 12px; }
    #art img { display: block; max-width: 1000px; max-height: 1000px; }
    </style>
    <body><div id="art"></div></body>
    """

    static func render(_ kind: PreviewKind) -> String {
        setup + (kind == .mermaid ? diagram : math) + bounds
    }

    private static let setup = """
    const art = document.getElementById("art");
    document.body.style.background = dark ? "#1c1c1e" : "#ffffff";
    document.body.style.color = dark ? "#ffffff" : "#1c1c1e";
    """

    private static let math = """
    katex.render(source, art, {
        displayMode: display, output: "mathml", throwOnError: true, trust: false,
        maxSize: 20, maxExpand: 500
    });
    if (!art.querySelector("math")) return null;
    """

    private static let diagram = """
    mermaid.initialize({
        startOnLoad: false, securityLevel: "strict", suppressErrorRendering: true,
        theme: dark ? "dark" : "default", fontFamily: "system-ui, sans-serif",
        htmlLabels: false, flowchart: { htmlLabels: false }, maxTextSize: 48000, maxEdges: 300
    });
    const result = await mermaid.render("diagram", source);
    if (!result.svg || result.svg.length > 2000000) return null;
    const url = URL.createObjectURL(new Blob([result.svg], {type: "image/svg+xml"}));
    const image = new Image();
    image.src = url;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) return null;
    const factor = Math.min(1, 1000 / image.naturalWidth, 1000 / image.naturalHeight);
    image.width = Math.ceil(image.naturalWidth * factor);
    image.height = Math.ceil(image.naturalHeight * factor);
    art.replaceChildren(image);
    """

    private static let bounds = """
    await document.fonts.ready;
    const rect = art.getBoundingClientRect();
    return [Math.ceil(rect.width), Math.ceil(rect.height)];
    """
}
