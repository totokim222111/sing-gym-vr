import unittest

from PIL import Image, ImageDraw

from quality import compare, measure, rasterize_svg


class QualityTest(unittest.TestCase):
    def test_identical_and_different_visible_colors(self):
        red = Image.new("RGBA", (32, 32), (255, 0, 0, 255))
        blue = Image.new("RGBA", red.size, (0, 0, 255, 255))
        self.assertEqual(compare(red, red), (1.0, 0.0))
        ssim, delta = compare(red, blue)
        self.assertLess(ssim, .4)
        # CIEDE2000 for sRGB red vs blue under the default D65 illuminant.
        self.assertAlmostEqual(delta, 52.88, delta=.03)

    def test_transparent_rgb_is_ignored_but_silhouette_changes_are_visible(self):
        first = Image.new("RGBA", (32, 32), (255, 0, 0, 0))
        second = Image.new("RGBA", first.size, (0, 255, 0, 0))
        self.assertEqual(compare(first, second), (1.0, 0.0))
        ImageDraw.Draw(second).rectangle((10, 9, 19, 27), fill="#0000ff")
        ssim, delta = compare(first, second)
        self.assertLess(ssim, .95)
        self.assertGreater(delta, 1)

    def test_rasterization_retains_viewbox_and_even_odd_hole(self):
        svg = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 8">'
               '<path fill="red" fill-rule="evenodd" d="M0 0H16V8H0Z M4 2H12V6H4Z"/></svg>')
        raster = rasterize_svg(svg, (64, 32))
        self.assertEqual(raster.getpixel((8, 8)), (255, 0, 0, 255))
        self.assertEqual(raster.getpixel((32, 16))[3], 0)
        self.assertEqual(measure(raster, svg, max_edge=64)["ssim"], 1.0)


if __name__ == "__main__":
    unittest.main()
