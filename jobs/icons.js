const icon = (() => {
    const ink = '#59339f', white = '#fffbff', pink = '#ff86bd', gold = '#ffdb61', blue = '#86e5ff';
    const shapes = {
        case: [[ink,'M5 2h6v3h4v10H1V5h4z'],[white,'M6 3h4v2H6z'],[gold,'M2 6h12v3H2zm0 4h12v4H2z'],[ink,'M6 8h4v3H6z'],[white,'M7 9h2v1H7zM2 6h11v1H2z']],
        note: [[ink,'M2 2h3V1h6v1h3v13H2z'],[white,'M3 3h10v11H3z'],[ink,'M5 2h6v3H5zM4 9h2v1h1V9h1V8h1V7h2v2h-1v1H9v1H8v1H6v-1H5v-1H4z'],[gold,'M6 2h4v2H6z']],
        database: [[ink,'M4 1h8v1h2v12h-2v1H4v-1H2V2h2z'],[blue,'M3 3h10v2H3zm0 4h10v2H3zm0 4h10v2H3z'],[white,'M4 3h2v2H4zm0 4h2v2H4zm0 4h2v2H4z']],
        search: [[ink,'M4 1h6v1h2v2h1v6h-2v1h2v1h1v1h1v2h-3v-1h-1v-1h-1v-1H4v-1H2V9H1V4h1V2h2z'],[white,'M4 3h6v1h1v5H9v1H4V9H3V4h1z']],
        save: [[ink,'M2 1h10v1h1v1h1v12H2z'],[white,'M4 2h7v4H4zM4 9h8v5H4z'],[ink,'M8 3h2v2H8zM5 10h6v1H5zM5 12h6v1H5z']],
        heart: [[ink,'M2 2h5v1h2V2h5v2h2v5h-2v2h-2v2h-2v2H6v-2H4v-2H2V9H0V4h2z'],[pink,'M2 4h1V3h3v1h1v1h2V4h1V3h3v1h1v1h1v3h-2v2h-2v2H9v2H7v-2H5v-2H3V8H1V5h1z'],[white,'M3 4h2v2H3z']],
        star: [[ink,'M7 1h2v2h1v2h5v3h-2v2h-1v2h1v3h-3v-1H9v-1H7v1H6v1H3v-3h1v-2H3V8H1V5h5V3h1z'],['var(--star,#ffdc55)','M7 4h2v2h5v1h-2v2h-1v4h-1v-1H9v-1H7v1H6v1H5V9H4V7H2V6h5z'],[white,'M6 7h2v1H6z']],
        gem: [[ink,'M4 2h8v2h2v2h2v3h-2v2h-2v2h-2v2H6v-2H4v-2H2V9H0V6h2V4h2z'],['#44dbbf','M5 3h6v2h2v2h2v1h-2v2h-2v2H9v2H7v-2H5v-2H3V8H1V7h2V5h2z'],['#aaffec','M5 3h6v2h2v2H3V5h2zM6 8h4v2H9v2H7v-2H6z'],[white,'M5 4h2v2H5z']],
        mushroom: [[ink,'M5 1h6v1h2v2h2v2h1v5h-1v1h-3v2h-1v1H5v-1H4v-2H1v-1H0V6h1V4h2V2h2z'],['#ff697e','M5 2h6v1h2v2h1v2h1v4h-3v-1H4v1H1V7h1V5h1V3h2z'],['#fff1cc','M5 11h6v3H5z'],[white,'M6 3h4v4H6zM2 6h2v3H2zm10 0h2v3h-2z'],[ink,'M6 11h1v2H6zm3 0h1v2H9z']],
        alien: [[ink,'M3 1h2v2H3zm8 0h2v2h-2zM5 3h6v2h2v2h2v6h-2v-2H3v2H1V7h2V5h2zM3 13h3v2H3zm7 0h3v2h-3z'],[blue,'M5 5h6v1h2v4H3V6h2z'],[ink,'M5 7h2v2H5zm4 0h2v2H9z']],
        flower: [[ink,'M5 1h6v3h3v1h1v5h-3v4H9v-1H7v1H4v-4H1V5h1V4h3z'],[pink,'M6 2h4v3h4v4h-3v4H9v-2H7v2H5V9H2V5h4z'],[gold,'M6 6h4v4H6z']],
        calendar: [[ink,'M4 1h2v2h4V1h2v2h3v12H1V3h3z'],[pink,'M2 4h12v2H2z'],[white,'M2 7h12v7H2z'],[ink,'M4 8h2v2H4zm3 0h2v2H7zm3 0h2v2h-2zm-6 3h2v2H4zm3 0h2v2H7z']],
        link: [[ink,'M2 3h5v2H4v7h7V9h2v5H2zM9 1h6v6h-2V5h-1v1h-1v1h-1v1H9v1H8v1H6V8h1V7h1V6h1V5h1V4h1V3H9z']]
    };
    return name => '<svg aria-hidden="true" viewBox="0 0 16 16" shape-rendering="crispEdges">' +
        (shapes[name] || shapes.gem).map(([fill, d]) => '<path fill="' + fill + '" d="' + d + '"/>').join('') + '</svg>';
})();
