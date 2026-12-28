/// <reference types="@figma/plugin-typings" />

import { invariant, maxBy, uniqBy } from "es-toolkit";
import { SMP_DEFAULT_FALLBACK_FONT } from "./smp-figma-plugin.const";
import { SmpSmartMatchStrategies } from "./smp-smart-match-strategies.enum";
import type { SmpPluginTypes } from "./smp-plugin-types.namespace";

export class SmpSetCharacters {
  // ───────────────────────────────
  // 🟩 PUBLIC STATIC METHODS
  // ───────────────────────────────
  static async setCharacters(
    node: TextNode,
    characters: string,
    options: SmpPluginTypes.SetCharactersOptions = {},
  ): Promise<boolean> {
    const fallbackFont: FontName = options.fallbackFont ?? { ...SMP_DEFAULT_FALLBACK_FONT };
    const currentFont = node.fontName;

    try {
      if (currentFont === figma.mixed) {
        await this._loadFontForMixedText(node, characters, fallbackFont, options.smartStrategy);
      } else {
        await figma.loadFontAsync(currentFont);
      }
    } catch (error) {
      console.warn(
        `Failed to load font and replaced it with fallback "${fallbackFont.family} ${fallbackFont.style}"`,
        error,
      );
      await figma.loadFontAsync(fallbackFont);
      node.fontName = fallbackFont;
    }

    try {
      node.characters = characters;
      return !0;
    } catch (error) {
      console.warn("Failed to set characters. Skipped.", error);
      return !1;
    }
  }

  // ───────────────────────────────
  // 🟥 PRIVATE STATIC METHODS
  // ───────────────────────────────
  private static _buildLinearOrder(node: TextNode): SmpPluginTypes.FontRange[] {
    const fontRanges: SmpPluginTypes.FontRange[] = [];
    const lineRanges = this._getDelimiterPos(node.characters, "\n");

    lineRanges.forEach(([lineStart, lineEnd]) => {
      const lineFont = node.getRangeFontName(lineStart, lineEnd);
      if (lineFont !== figma.mixed) {
        fontRanges.push({
          start: lineStart,
          delimiter: "\n",
          family: lineFont.family,
          style: lineFont.style,
        });
        return;
      }

      this._getDelimiterPos(node.characters, " ", lineStart, lineEnd).forEach(
        ([spaceStart, spaceEnd]) => {
          let spaceFont = node.getRangeFontName(spaceStart, spaceEnd);
          if (spaceFont === figma.mixed) {
            spaceFont = node.getRangeFontName(spaceStart, Math.min(spaceStart + 1, spaceEnd));
          }
          if (spaceFont === figma.mixed) return;

          fontRanges.push({
            start: spaceStart,
            delimiter: " ",
            family: spaceFont.family,
            style: spaceFont.style,
          });
        },
      );
    });

    return fontRanges.sort((left, right) => left.start - right.start);
  }

  private static _getDelimiterPos(
    value: string,
    delimiter: string,
    startIndex = 0,
    endIndex = value.length,
  ): Array<[number, number]> {
    const indices: Array<[number, number]> = [];
    let segmentStart = startIndex;

    for (let index = startIndex; index < endIndex; index++) {
      if (value[index] !== delimiter) continue;
      if (index !== segmentStart) indices.push([segmentStart, index]);
      segmentStart = index + 1;
    }

    if (segmentStart < endIndex) indices.push([segmentStart, endIndex]);
    return indices;
  }

  private static _loadFontForMixedText(
    node: TextNode,
    characters: string,
    fallbackFont: FontName,
    strategy?: SmpSmartMatchStrategies,
  ): Promise<boolean> {
    const matchers = new Map<SmpSmartMatchStrategies, () => Promise<boolean>>([
      [SmpSmartMatchStrategies.EXPERIMENTAL, () => this._setCharactersWithSmartMatchFont(node, characters, fallbackFont)],
      [SmpSmartMatchStrategies.STRICT, () => this._setCharactersWithStrictMatchFont(node, characters, fallbackFont)],
      [SmpSmartMatchStrategies.PREVAIL, () => this._setCharactersWithPrevailingFont(node, fallbackFont)],
    ]);

    const runMatch = strategy ? matchers.get(strategy) : undefined;
    if (runMatch) return runMatch();
    return this._setCharactersWithFirstFont(node, fallbackFont);
  }

  private static async _setCharactersWithFirstFont(
    node: TextNode,
    fallbackFont: FontName,
  ): Promise<boolean> {
    const firstCharacterFont = node.characters.length > 0
      ? node.getRangeFontName(0, 1)
      : figma.mixed;
    const targetFont = firstCharacterFont === figma.mixed ? fallbackFont : firstCharacterFont;
    await figma.loadFontAsync(targetFont);
    node.fontName = targetFont;
    return !0;
  }

  private static async _setCharactersWithPrevailingFont(
    node: TextNode,
    fallbackFont: FontName,
  ): Promise<boolean> {
    const fontCounts = new Map<string, { font: FontName; count: number }>();

    for (let index = 0; index < node.characters.length; index++) {
      const font = node.getRangeFontName(index, index + 1);
      if (font === figma.mixed) continue;
      const key = `${font.family}::${font.style}`;
      fontCounts.set(key, { font, count: (fontCounts.get(key)?.count ?? 0) + 1 });
    }

    const prevalentFont = maxBy([...fontCounts.values()], ({ count }) => count)?.font ?? fallbackFont;
    await figma.loadFontAsync(prevalentFont);
    node.fontName = prevalentFont;
    return !0;
  }

  private static async _setCharactersWithSmartMatchFont(
    node: TextNode,
    characters: string,
    fallbackFont: FontName,
  ): Promise<boolean> {
    const fontRanges = this._buildLinearOrder(node);
    const fontsToLoad = uniqBy(fontRanges, ({ family, style }) => `${family}::${style}`).map(
      ({ family, style }): FontName => ({ family, style }),
    );

    await Promise.all([...fontsToLoad, fallbackFont].map((font) => figma.loadFontAsync(font)));
    node.fontName = fallbackFont;
    node.characters = characters;

    let previousPosition = 0;
    fontRanges.forEach(({ family, style, delimiter }) => {
      if (previousPosition >= node.characters.length) return;
      const delimiterPosition = node.characters.indexOf(delimiter, previousPosition);
      const endPosition = delimiterPosition > previousPosition
        ? delimiterPosition
        : node.characters.length;
      node.setRangeFontName(previousPosition, endPosition, { family, style });
      previousPosition = endPosition + 1;
    });

    return !0;
  }

  private static async _setCharactersWithStrictMatchFont(
    node: TextNode,
    characters: string,
    fallbackFont: FontName,
  ): Promise<boolean> {
    const fontRanges = new Map<string, FontName>();
    let rangeStart = 0;

    for (let index = 1; index <= node.characters.length; index++) {
      const startFont = node.getRangeFontName(rangeStart, rangeStart + 1);
      if (startFont === figma.mixed) {
        rangeStart = index;
        continue;
      }
      const currentFont = index < node.characters.length
        ? node.getRangeFontName(index, index + 1)
        : null;
      const sameFont = currentFont
        && currentFont !== figma.mixed
        && currentFont.family === startFont.family
        && currentFont.style === startFont.style;
      if (sameFont) continue;

      fontRanges.set(`${rangeStart}_${index}`, startFont);
      rangeStart = index;
    }

    await figma.loadFontAsync(fallbackFont);
    node.fontName = fallbackFont;
    node.characters = characters;

    await Promise.all(
      [...fontRanges.entries()].map(async ([range, font]) => {
        invariant(range.includes("_"), "Invalid font range key");
        const [start, end] = range.split("_").map(Number);
        await figma.loadFontAsync(font);
        node.setRangeFontName(start, end, font);
      }),
    );

    return !0;
  }
}
