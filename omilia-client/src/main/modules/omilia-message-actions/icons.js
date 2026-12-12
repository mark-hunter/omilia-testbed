const ICONS = Object.freeze({
    "pop-out": Object.freeze({
        viewBox: "0 0 24 24",
        paths: Object.freeze([
            Object.freeze({ d: "M14 4h6v6M20 4l-9 9", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" }),
            Object.freeze({ d: "M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" }),
        ]),
    }),
    check: Object.freeze({
        viewBox: "0 0 24 24",
        paths: Object.freeze([
            Object.freeze({ d: "m5 12 4.5 4.5L19 7", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" }),
        ]),
    }),
    warning: Object.freeze({
        viewBox: "0 0 24 24",
        paths: Object.freeze([
            Object.freeze({ d: "M12 3 2.8 19h18.4L12 3Z", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" }),
            Object.freeze({ d: "M12 9v4m0 3h.01", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" }),
        ]),
    }),
    newspaper: Object.freeze({
        viewBox: "0 0 24 24",
        paths: Object.freeze([
            Object.freeze({ d: "M4 4.5h14.5A1.5 1.5 0 0 1 20 6v13.5H6a2 2 0 0 1-2-2v-13Z", fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" }),
            Object.freeze({ d: "M4 7.5h16M7 10h5v4H7zM14.5 10H17m-2.5 2H17M7 16.5h10M7 18.5h10", fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round", strokeLinejoin: "round" }),
        ]),
    }),
});

export function resolveIcon(identifier) {
    return typeof identifier === "string" && Object.hasOwn(ICONS, identifier) ? ICONS[identifier] : null;
}

export const iconIdentifiers = Object.freeze(Object.keys(ICONS));