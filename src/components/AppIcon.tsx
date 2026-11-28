import React, { useEffect, useState } from "react";
import { Image, Text, View } from "react-native";
import { Globe, Layers } from "lucide-react-native";
import { getAppIcon, getCachedAppIcon } from "../services/appListService";
import { colors, font, radius } from "../theme";

interface Props {
  packageName?: string;
  name?: string;
  type?: "app" | "website" | "category";
  size?: number;
}

// The real launcher icon when the package is installed; otherwise a quiet tile
// with the site/category glyph or the app's first letter.
const AppIcon: React.FC<Props> = ({ packageName, name, type = "app", size = 40 }) => {
  const key = type === "app" ? packageName : undefined;
  const [uri, setUri] = useState<string | null | undefined>(key ? getCachedAppIcon(key) : null);

  useEffect(() => {
    let live = true;
    if (!key) { setUri(null); return; }
    const cached = getCachedAppIcon(key);
    if (cached !== undefined) { setUri(cached); return; }
    getAppIcon(key).then(u => { if (live) setUri(u); });
    return () => { live = false; };
  }, [key]);

  const box = { width: size, height: size, borderRadius: Math.round(size * 0.28) };

  if (uri) {
    return <Image source={{ uri }} style={[box, { backgroundColor: colors.raised }]} />;
  }
  return (
    <View style={[box, { backgroundColor: colors.raised, alignItems: "center", justifyContent: "center" }]}>
      {type === "website" ? (
        <Globe size={size * 0.45} color={colors.textMuted} strokeWidth={1.5} />
      ) : type === "category" ? (
        <Layers size={size * 0.45} color={colors.textMuted} strokeWidth={1.5} />
      ) : (
        <Text style={{ fontFamily: font.medium, fontSize: size * 0.4, color: colors.textSecondary }}>
          {(name || packageName || "?").trim().charAt(0).toUpperCase()}
        </Text>
      )}
    </View>
  );
};

export default React.memo(AppIcon);
