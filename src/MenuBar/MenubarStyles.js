// Shared styling for Menubar.jsx (desktop) and MobileMenubar.jsx (mobile).
// All colors live in COLORS. No black (or black-based) colors are used here.
import MuiAppBar from "@mui/material/AppBar";
import MuiDrawer from "@mui/material/Drawer";
import TextField from "@mui/material/TextField";
import { styled } from "@mui/material/styles";

/* -------------------------------------------------------------------------- */
/*  Tokens                                                                    */
/* -------------------------------------------------------------------------- */

export const drawerWidth = 240;

export const COLORS = {
  // surfaces
  surface: "#f3f4f7", // light grey shade for the menu
  surfaceExpiredDesktop: "#fdecec", // soft red tint when the subscription lapsed
  surfaceExpiredMobile: "#fdecec",
  selectedBg: "rgba(64, 151, 255, 0.12)", // accent tint
  selectedSolid: "#dee9f8", // selectedBg flattened onto the grey surface (badge ring)
  hover: "#e6e9ef",
  brandBg: "#2f4358", // legacy header pill
  chipBg: "#2f4358",
  iconCircleBg: "#eef2f7",
  avatarTint: "#e8f1fe",

  // content
  accent: "#4097FF",
  white: "#fff",
  text: "#334155", // slate-700
  textMuted: "#64748b", // slate-500
  icon: "#4a5568", // neutral slate used for icons

  // Greenwave brand header
  brandBlue: "#1565a7", // "Operations"
  brandGreen: "#8dc63f", // leaf green ("360")
  brandGreenDeep: "#5ea02c", // logo tile background (white logo sits on it)

  // lines
  divider: "#dde1e8",
  dividerMobile: "#dde1e8",

  // search field
  fieldBorder: "#cbd5e1",
  fieldBorderHover: "#94a3b8",
  fieldBorderFocus: "#4097FF",
  fieldUnderline: "#94a3b8",

  // shadows (slate tint, not black)
  shadowTint: "rgba(71, 85, 105, 0.18)",
};

const isLapsed = (status) => status === 2 || status === 3;

/** Background for desktop surfaces (appbar, drawer, sticky sections, popover) */
export const surfaceColor = (status) =>
  isLapsed(status) ? COLORS.surfaceExpiredDesktop : COLORS.surface;

/** Background for mobile surfaces */
export const mobileSurfaceColor = (status) =>
  isLapsed(status) ? COLORS.surfaceExpiredMobile : COLORS.surface;

/** Mobile lists force the surface color with !important when not expired */
export const mobileListBg = (status) =>
  isLapsed(status) ? COLORS.surfaceExpiredMobile : `${COLORS.surface} !important`;

/* -------------------------------------------------------------------------- */
/*  Shared sx helpers                                                         */
/* -------------------------------------------------------------------------- */

export const selectedBorder = `5px solid ${COLORS.accent}`;

/** <Link> wrapper used to keep hrefs without default link styling */
export const linkStyle = {
  textDecoration: "none",
  color: COLORS.text,
};

/** <ListItem> row: just spacing, selection is shown on the button itself */
export const navItemSx = () => ({
  px: 0.75,
  py: "2px",
  background: "transparent",
});

/** <ListItemButton> of a nav entry: rounded tile, tinted when selected */
export const navButtonSx = (isSelected, open) => ({
  position: "relative",
  minHeight: open ? 44 : 40,
  ...(open && { px: 1.5 }),
  justifyContent: open ? "initial" : "center",
  color: isSelected ? COLORS.accent : COLORS.text,
  borderRadius: "10px",
  background: isSelected ? COLORS.selectedBg : "transparent",
  transition: "background-color 0.2s ease",
  // colour the notification badge ring uses, so it blends with the tile
  ...(isSelected && { "--badge-ring": COLORS.selectedSolid }),
  "&:hover": {
    background: isSelected ? COLORS.selectedBg : COLORS.hover,
    ...(!isSelected && { "--badge-ring": COLORS.hover }),
  },
  // slim accent bar on the left of the selected entry (expanded menu only)
  ...(isSelected &&
    open && {
      "&::before": {
        content: '""',
        position: "absolute",
        left: 0,
        top: "50%",
        transform: "translateY(-50%)",
        width: 3,
        height: 20,
        borderRadius: "0 3px 3px 0",
        background: COLORS.accent,
      },
    }),
});

/**
 * <ListItemIcon> of a nav entry. Fixed-width box so every label lines up
 * regardless of how wide the individual icon glyph is.
 */
export const navIconSx = (isSelected, open) => ({
  color: isSelected ? COLORS.accent : COLORS.icon,
  justifyContent: "center",
  alignItems: "center",
  ...(open
    ? {
        minWidth: 28,
        width: 28,
        mr: 1.75,
        "& svg": { fontSize: "1.05rem", width: "1.25em", height: "1em" },
      }
    : {
        // collapsed rail: natural icon size, centred
        minWidth: 0,
        width: "1rem",
        mr: 0,
      }),
});

/** Typography inside a nav label */
export const navTextSx = (isSelected) => ({
  fontSize: "0.9rem",
  lineHeight: 1.3,
  color: isSelected ? COLORS.accent : COLORS.text,
  fontWeight: isSelected ? 600 : 400,
});

/** <ListItemText> of a nav entry */
export const navLabelSx = (open, color) => ({
  m: 0,
  // collapsed rail: the (invisible) label must not take space, or the icon is pushed off-centre
  display: open ? "block" : "none",
  opacity: open ? 1 : 0,
  whiteSpace: open ? "pre-wrap" : "none",
  ...(color && { color }),
});

/** Notification badge on a nav icon: small pill with a ring matching the menu surface */
export const navBadgeSx = (status) => ({
  "& .MuiBadge-badge": {
    minWidth: 17,
    height: 17,
    padding: "0 4px",
    boxSizing: "border-box",
    fontSize: "0.625rem",
    fontWeight: 600,
    lineHeight: 1,
    letterSpacing: 0,
    background: COLORS.accent,
    color: COLORS.white,
    border: `2px solid var(--badge-ring, ${surfaceColor(status)})`,
    top: 1,
    right: -2,
    transform: "scale(1) translate(50%, -50%)",
    transformOrigin: "100% 0%",
  },
  "& .MuiBadge-invisible": { transform: "scale(0) translate(50%, -50%)" },
});

/** Expand / collapse chevron buttons */
export const expandButtonSx = {
  color: COLORS.text,
  borderRadius: "12px",
  "&:hover": { background: COLORS.hover },
};

export const userMenuIconSx = { color: COLORS.icon };

/** Row inside the user/admin popover */
export const userMenuItemSx = (isActive) => ({
  borderLeft: isActive ? selectedBorder : "none",
  background: isActive ? COLORS.selectedBg : "",
  "&:hover": { background: COLORS.hover },
});

export const dividerSx = { borderColor: COLORS.divider };
export const mobileDividerSx = { borderColor: COLORS.dividerMobile };
export const menuDividerSx = {
  borderColor: COLORS.divider,
  margin: "3px 0px !important",
};

/** "No Reports Found" / "No Dashboard Found" chip */
export const noResultsChipSx = {
  display: "flex",
  justifyContent: "center",
  alignItems: "center",
  backgroundColor: COLORS.hover,
  color: COLORS.text,
  margin: "0.5rem",
};

/** Hamburger / chevron toggle button: centred hit-area */
export const menuToggleButtonSx = {
  width: 40,
  height: 40,
  padding: "8px",
  color: COLORS.icon,
  borderRadius: "12px",
  "&:hover": { background: COLORS.hover },
};

/** Icon inside the toggle button */
export const menuToggleIconSx = { color: COLORS.icon, fontSize: "1.6rem" };

/** Plain icon used for the install button */
export const circleIconSx = {
  color: COLORS.icon,
  padding: "0.2rem",
  borderRadius: "50%",
  width: "1.15em",
  height: "1.15em",
};

/** Sticky header / footer sections inside the desktop drawer */
export const stickySectionStyle = (status, edge) => ({
  position: "sticky",
  [edge]: "0",
  left: "0",
  ...(edge === "bottom" && { marginTop: "auto" }),
  background: surfaceColor(status),
  zIndex: "+1",
});

/* -------------------------------------------------------------------------- */
/*  Search field (reports / logbook dashboard)                                */
/* -------------------------------------------------------------------------- */

export const CssTextField = styled(TextField)({
  "& label.Mui-focused": { color: COLORS.accent },
  "& label.MuiInputLabel-root": { color: COLORS.textMuted },
  "& .MuiInput-underline:after": { borderBottomColor: COLORS.fieldUnderline },
  "& .MuiOutlinedInput-root": {
    "& fieldset": { borderColor: COLORS.fieldBorder },
    "&:hover fieldset": { borderColor: COLORS.fieldBorderHover },
    "&.Mui-focused fieldset": { borderColor: COLORS.fieldBorderFocus },
  },
});

export const searchInputProps = { style: { color: COLORS.text } };

/* -------------------------------------------------------------------------- */
/*  Desktop: drawer + appbar                                                  */
/* -------------------------------------------------------------------------- */

const openedMixin = (theme) => ({
  width: drawerWidth,
  transition: theme.transitions.create("width", {
    easing: theme.transitions.easing.sharp,
    duration: theme.transitions.duration.enteringScreen,
  }),
  overflowX: " hidden",
});

const closedMixin = (theme) => ({
  transition: theme.transitions.create("width", {
    easing: theme.transitions.easing.sharp,
    duration: theme.transitions.duration.leavingScreen,
  }),
  overflowX: "hidden",
  width: `calc(${theme.spacing(7)} + 1px)`, // 57px slim rail
});

export const DrawerHeader = styled("div")(({ theme }) => ({
  display: "flex",
  alignItems: "center",
  justifyContent: "flex-end",
  padding: theme.spacing(0, 1),
  // necessary for content to be below app bar
  ...theme.mixins.toolbar,
}));

/**
 * Header of the sidebar (hamburger row). Taller than the toolbar spacer so the
 * hamburger has breathing room; collapsed = centred, expanded = logo + chevron.
 */
export const SidebarHeader = styled("div", {
  shouldForwardProp: (prop) => prop !== "open",
})(({ open }) => ({
  display: "flex",
  alignItems: "center",
  justifyContent: open ? "space-between" : "center",
  minHeight: 72,
  padding: open ? "12px 16px 12px 20px" : "12px 0",
  boxSizing: "border-box",
}));

export const AppBar = styled(MuiAppBar, {
  shouldForwardProp: (prop) => prop !== "open",
})(({ theme, open }) => ({
  zIndex: theme.zIndex.drawer + 1,
  transition: theme.transitions.create(["width", "margin"], {
    easing: theme.transitions.easing.sharp,
    duration: theme.transitions.duration.leavingScreen,
  }),
  ...(open && {
    marginLeft: drawerWidth,
    width: `calc(100% - ${drawerWidth}px)`,
    transition: theme.transitions.create(["width", "margin"], {
      easing: theme.transitions.easing.sharp,
      duration: theme.transitions.duration.enteringScreen,
    }),
  }),
}));

export const Drawer = styled(MuiDrawer, {
  shouldForwardProp: (prop) => prop !== "open",
})(({ theme, open }) => ({
  width: drawerWidth,
  flexShrink: 0,
  whiteSpace: "nowrap",
  boxSizing: "border-box",
  ...(open && {
    ...openedMixin(theme),
    "& .MuiDrawer-paper": openedMixin(theme),
  }),
  ...(!open && {
    ...closedMixin(theme),
    "& .MuiDrawer-paper": closedMixin(theme),
  }),
}));

export const desktopAppBarSx = (status) => ({
  zIndex: 500,
  background: surfaceColor(status),
  color: COLORS.text,
  boxShadow: "none",
  borderBottom: `1px solid ${COLORS.divider}`,
});

export const desktopDrawerSx = (status) => ({
  background: surfaceColor(status),
  "& .MuiDrawer-paper": {
    background: `${surfaceColor(status)} !important`,
    borderRight: `1px solid ${COLORS.divider}`,
  },
});

/** Brand lockup in the sidebar header: logo tile + product name */
export const brandLockupSx = {
  display: "flex",
  alignItems: "center",
  gap: "10px",
  minWidth: 0,
};

export const brandLogoSx = {
  flexShrink: 0,
  width: 38,
  height: 38,
  p: "5px",
  boxSizing: "border-box",
  borderRadius: "12px",
  background: COLORS.brandGreenDeep,
  boxShadow: "0 3px 8px rgba(74, 138, 36, 0.3)", // soft green glow
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  "& img": { width: "100%", height: "100%", objectFit: "contain" },
};

export const brandNameSx = {
  fontSize: "1.05rem",
  fontWeight: 700,
  letterSpacing: "-0.01em",
  lineHeight: 1.2,
  color: COLORS.brandBlue,
};

export const brandAccentSx = { color: COLORS.brandGreen };

export const headerChipSx = {
  backgroundColor: COLORS.brandBg,
  color: COLORS.white,
};

export const userAvatarSx = {
  width: 35,
  height: 35,
  fontSize: "0.9rem",
  background: COLORS.accent,
  color: COLORS.white,
};

export const userNameButtonSx = {
  border: `1px solid ${COLORS.fieldBorder}`,
  color: COLORS.text,
  borderRadius: "1rem",
  whiteSpace: "pre-line",
  fontSize: "0.75rem",
};

/* -------------------------------------------------------------------------- */
/*  Mobile: drawer + appbar                                                   */
/* -------------------------------------------------------------------------- */

export const MobileMain = styled("main", {
  shouldForwardProp: (prop) => prop !== "open",
})(({ theme }) => ({
  flexGrow: 1,
  padding: theme.spacing(3),
  transition: theme.transitions.create("margin", {
    easing: theme.transitions.easing.sharp,
    duration: theme.transitions.duration.leavingScreen,
  }),
  marginLeft: `-${drawerWidth}px`,
  variants: [
    {
      props: ({ open }) => open,
      style: {
        transition: theme.transitions.create("margin", {
          easing: theme.transitions.easing.easeOut,
          duration: theme.transitions.duration.enteringScreen,
        }),
        marginLeft: 0,
      },
    },
  ],
}));

export const MobileAppBar = styled(MuiAppBar, {
  shouldForwardProp: (prop) => prop !== "open",
})(({ theme }) => ({
  transition: theme.transitions.create(["margin", "width"], {
    easing: theme.transitions.easing.sharp,
    duration: theme.transitions.duration.leavingScreen,
  }),
  variants: [
    {
      props: ({ open }) => open,
      style: {
        width: `calc(100% - ${drawerWidth}px)`,
        marginLeft: `${drawerWidth}px`,
        transition: theme.transitions.create(["margin", "width"], {
          easing: theme.transitions.easing.easeOut,
          duration: theme.transitions.duration.enteringScreen,
        }),
      },
    },
  ],
}));

export const MobileDrawerHeader = styled("div")(({ theme }) => ({
  display: "flex",
  alignItems: "center",
  padding: theme.spacing(0, 1),
  // necessary for content to be below app bar
  ...theme.mixins.toolbar,
  justifyContent: "flex-end",
}));

export const mobileAppBarSx = (status) => ({
  background: mobileSurfaceColor(status),
  color: COLORS.text,
  // Tinted (non-black) version of the original shadow. The original value was
  // written as "box-shadow: ..." inside the property, which is invalid CSS.
  boxShadow: `${COLORS.shadowTint} 0px 2px 5px -1px`,
});

export const mobileDrawerSx = (status) => ({
  width: drawerWidth,
  flexShrink: 0,
  "& .MuiDrawer-paper": {
    width: drawerWidth,
    boxSizing: "border-box",
    background: mobileSurfaceColor(status),
  },
});

export const mobileTitleSx = {
  fontSize: "0.6rem",
  background: COLORS.avatarTint,
  color: COLORS.accent,
  padding: "5px 10px",
  borderRadius: "2rem",
};

export const mobileAvatarSx = {
  width: 28,
  height: 28,
  fontSize: "0.75rem",
  background: COLORS.avatarTint,
  color: COLORS.accent,
  marginLeft: "auto",
};
