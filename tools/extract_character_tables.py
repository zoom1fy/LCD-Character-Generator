"""Extract character glyph data from the symbol-table PDFs.

Run from the repository root:
    python tools/extract_character_tables.py

Requires: PyMuPDF (fitz), Pillow, numpy.

The generated file is assets/js/character-tables-data.js. Each glyph is stored
as two hex digits per row, one byte per row, with bit 4 (0x10) as the leftmost
column and bit 0 (0x01) as the rightmost column.

Sources:
  * assets/pdf/HD44780U_symbols_table.pdf - vector dot patterns, two ROM codes
    (A00 on page 1, A02 on page 2). A00 uses a 5x10 dot grid, A02 uses 5x8.
  * assets/pdf/MT-20S4A_symbols_table.pdf - scanned 5x8 dot patterns, two pages
    (Page 0 on page 1, Page 1 on page 2). Embedded CCITT images are decoded
    bottom-up by the PDF, so they are flipped vertically here.
"""

import io
from pathlib import Path

import fitz
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
HD_PDF = ROOT / "assets" / "pdf" / "HD44780U_symbols_table.pdf"
MT_PDF = ROOT / "assets" / "pdf" / "MT–20S4A_symbols_table.pdf"
OUT_JS = ROOT / "assets" / "js" / "character-tables-data.js"


def encode_pattern(grid):
    """Encode a list of rows (each 5 bits) as two hex digits per row."""
    parts = []
    for row in grid:
        value = 0
        for bit in row:
            value = (value << 1) | (1 if bit else 0)
        parts.append(f"{value:02X}")
    return "".join(parts)


def dedup(values, tolerance=1.0):
    result = []
    for value in sorted(values):
        if not result or value - result[-1] > tolerance:
            result.append(value)
    return result


def extract_hd_page(doc, page_index):
    """Extract 256 character codes from one HD44780U vector table page."""
    page = doc[page_index]
    drawings = page.get_drawings()

    # The outer table frame is the only large stroked rectangle.
    frame = next(
        d["rect"]
        for d in drawings
        if d["type"] == "s" and d["rect"].width > 300 and d["rect"].height > 400
    )

    x_lines, y_lines = [], []
    for drawing in drawings:
        for item in drawing["items"]:
            if item[0] != "l":
                continue
            start, end = item[1], item[2]
            if abs(start.x - end.x) < 0.01 and abs(start.y - end.y) > 100:
                x_lines.append(start.x)
            elif abs(start.y - end.y) < 0.01 and abs(start.x - end.x) > 100:
                if 60 < start.y < 600:
                    y_lines.append(start.y)

    x_bounds = dedup(x_lines) + [frame.x1]
    y_bounds = dedup(y_lines) + [frame.y1]
    assert len(x_bounds) == 17 and len(y_bounds) == 17, (len(x_bounds), len(y_bounds))

    # A00 (page 0) has 10 dot rows; A02 (page 1) has 8 dot rows.
    grid_rows = 10 if page_index == 0 else 8
    first_row_offset = 1.9 if page_index == 0 else 1.5
    pitch = 3.0

    dots = [
        d["rect"]
        for d in drawings
        if d["type"] == "f"
        and abs(d["rect"].width - 2.51) < 0.15
        and abs(d["rect"].height - 2.51) < 0.15
    ]

    glyphs = {}
    for row_lower in range(16):
        for col_upper in range(16):
            xl, xr = x_bounds[col_upper], x_bounds[col_upper + 1]
            yt, yb = y_bounds[row_lower], y_bounds[row_lower + 1]
            xc = (xl + xr) / 2
            cell_dots = [
                r for r in dots if xl < r.x0 and r.x1 < xr and yt < r.y0 and r.y1 < yb
            ]
            if not cell_dots:
                continue

            grid = [[0] * 5 for _ in range(grid_rows)]
            for rect in cell_dots:
                cx = (rect.x0 + rect.x1) / 2
                cy = (rect.y0 + rect.y1) / 2
                col = round((cx - xc) / pitch + 2)
                row = round((cy - yt - first_row_offset) / pitch)
                assert 0 <= col < 5 and 0 <= row < grid_rows, (
                    hex((col_upper << 4) | row_lower),
                    col,
                    row,
                )
                assert grid[row][col] == 0, hex((col_upper << 4) | row_lower)
                grid[row][col] = 1

            code = (col_upper << 4) | row_lower
            glyphs[code] = encode_pattern(grid)

    # Code 0x20 is the blank space character; the datasheet leaves the cell empty.
    glyphs.setdefault(0x20, "00" * grid_rows)
    return grid_rows, glyphs


def extract_mt_page(doc, page_index):
    """Extract 256 character codes from one scanned MT-20S4A table page."""
    page = doc[page_index]
    image_info = page.get_image_info(xrefs=True)[0]
    bx0, by0, bx1, by1 = image_info["bbox"]
    image_xref = image_info["xref"]
    image_info_raw = doc.extract_image(image_xref)
    raw = np.array(Image.open(io.BytesIO(image_info_raw["image"])))[::-1]
    img_w, img_h = image_info["width"], image_info["height"]

    boxes = [
        d["rect"]
        for d in page.get_drawings()
        if d["type"] == "s"
        and abs(d["rect"].width - 18.16) < 0.5
        and abs(d["rect"].height - 25.72) < 0.5
    ]
    x_starts = sorted({round(b.x0, 2) for b in boxes})
    y_starts = sorted({round(b.y0, 2) for b in boxes})
    assert len(x_starts) == 16 and len(y_starts) == 16

    def cell_image(col, row):
        box = next(
            b
            for b in boxes
            if abs(b.x0 - x_starts[col]) < 0.1 and abs(b.y0 - y_starts[row]) < 0.1
        )
        px0 = round((box.x0 - bx0) * img_w / (bx1 - bx0))
        px1 = round((box.x1 - bx0) * img_w / (bx1 - bx0))
        py0 = round((box.y0 - by0) * img_h / (by1 - by0))
        py1 = round((box.y1 - by0) * img_h / (by1 - by0))
        return raw[py0 : py1 + 1, px0 : px1 + 1] > 0

    # Codes 0x00-0x07 are CGRAM placeholders (marked "x" in the datasheet).
    bboxes = {}
    for row_lower in range(16):
        for col_upper in range(16):
            if col_upper == 0 and row_lower < 8:
                continue
            mask = cell_image(col_upper, row_lower)
            ys, xs = np.where(mask)
            if len(xs) == 0:  # blank space, code 0x20
                continue
            bboxes[(col_upper, row_lower)] = (
                int(xs.min()),
                int(xs.max()),
                int(ys.min()),
                int(ys.max()),
            )

    # The scanned glyph rows/columns are slightly offset from the vector cell
    # frames, so each table column/row gets its own grid origin.
    x_origin = {
        col: min(bbox[0] for (c, _), bbox in bboxes.items() if c == col)
        for col in range(16)
    }
    y_origin = {
        row: min(bbox[2] for (_, r), bbox in bboxes.items() if r == row)
        for row in range(16)
    }

    pitch = 10.72
    glyphs = {}
    for row_lower in range(16):
        for col_upper in range(16):
            if col_upper == 0 and row_lower < 8:
                continue
            mask = cell_image(col_upper, row_lower)
            ys, xs = np.where(mask)
            if len(xs) == 0:
                code = (col_upper << 4) | row_lower
                assert code == 0x20
                glyphs[code] = "00" * 8
                continue

            grid = [[0] * 5 for _ in range(8)]
            for row in range(8):
                for col in range(5):
                    cx = round(x_origin[col_upper] + (col + 0.5) * pitch)
                    cy = round(y_origin[row_lower] + (row + 0.5) * pitch)
                    patch = mask[cy - 1 : cy + 2, cx - 1 : cx + 2]
                    fraction = float(patch.mean())
                    assert fraction in (0.0, 1.0), (
                        hex((col_upper << 4) | row_lower),
                        row,
                        col,
                        fraction,
                    )
                    grid[row][col] = 1 if fraction > 0.5 else 0

            # Verify that the sampled bitmap covers exactly the visible glyph.
            on_rows = [r for r, values in enumerate(grid) if any(values)]
            on_cols = [c for c in range(5) if any(values[c] for values in grid)]
            assert on_rows and on_cols, (
                "empty sampled glyph",
                hex((col_upper << 4) | row_lower),
                (int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max())),
                x_origin[col_upper],
                y_origin[row_lower],
            )
            x_min = x_origin[col_upper] + on_cols[0] * pitch
            y_min = y_origin[row_lower] + on_rows[0] * pitch
            # Scanned glyph edges can drift a couple of pixels relative to the
            # sampled grid origin, so allow a small tolerance here.
            assert abs(round(x_min) - int(xs.min())) <= 3, (
                hex((col_upper << 4) | row_lower),
                "x",
                x_min,
                int(xs.min()),
            )
            assert abs(round(y_min) - int(ys.min())) <= 3, (
                hex((col_upper << 4) | row_lower),
                "y",
                y_min,
                int(ys.min()),
                on_rows,
            )

            glyphs[(col_upper << 4) | row_lower] = encode_pattern(grid)

    return 8, glyphs


def format_table(key, rows, glyphs):
    lines = [f"  '{key}': {{", f"    rows: {rows},", "    glyphs: {"]
    for code in sorted(glyphs):
        lines.append(f"      '{code:02X}': '{glyphs[code]}',")
    lines.extend(["    },", "  },"])
    return "\n".join(lines)


def main():
    hd_doc = fitz.open(HD_PDF)
    mt_doc = fitz.open(MT_PDF)
    tables = [
        ("hd44780u-a00", *extract_hd_page(hd_doc, 0)),
        ("hd44780u-a02", *extract_hd_page(hd_doc, 1)),
        ("mt20s4a-p0", *extract_mt_page(mt_doc, 0)),
        ("mt20s4a-p1", *extract_mt_page(mt_doc, 1)),
    ]

    output = [
        "/*",
        " * Character table bitmaps extracted from the datasheet PDFs in assets/pdf/.",
        " * Generated by tools/extract_character_tables.py - do not edit by hand.",
        " *",
        " * Each glyph is a string of two hex digits per dot row (5 bits per row,",
        " * bit 4 is the leftmost column). `rows` is the dot grid height of the source",
        " * table: 10 for HD44780U ROM A00, 8 for the other tables.",
        " */",
        "const CHARACTER_TABLES = {",
    ]
    output.append("\n".join(format_table(*table) for table in tables))
    output.append("};")
    output.append("")
    OUT_JS.write_text("\n".join(output), encoding="utf-8")
    for key, rows, glyphs in tables:
        print(f"{key}: {len(glyphs)} glyphs, {rows} rows")


if __name__ == "__main__":
    main()
