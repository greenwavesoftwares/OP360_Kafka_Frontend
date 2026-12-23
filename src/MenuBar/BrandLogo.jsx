import React from "react";
import { Box, Typography } from "@mui/material";
import { brandAccentSx, brandLockupSx, brandLogoSx, brandNameSx } from "./MenubarStyles";

import logo from "./gwlogo.png";

/** Logo + product name shown at the top of the desktop sidebar and the mobile drawer. */
export default function BrandLogo() {
  return (
    <Box sx={brandLockupSx}>
      <Box component="img" src={logo} alt="Greenwave logo" sx={brandLogoSx} />
      <Typography sx={brandNameSx} noWrap>
        Operations<Box component="span" sx={brandAccentSx}>360</Box>
      </Typography>
    </Box>
  );
}
