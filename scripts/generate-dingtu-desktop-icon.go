// Command generate-dingtu-desktop-icon derives the square desktop icon from
// the approved Stratronix horizontal logo. It intentionally uses only the Go
// standard library so release assets can be regenerated on a clean builder.
package main

import (
	"image"
	"image/color"
	"image/draw"
	"image/png"
	"log"
	"os"
)

const (
	canvasSize = 1024
	inset      = 32
	radius     = 190
)

func main() {
	if len(os.Args) != 3 {
		log.Fatalf("usage: %s <red_logo.png> <desktop-icon.png>", os.Args[0])
	}
	sourceFile, err := os.Open(os.Args[1])
	if err != nil {
		log.Fatal(err)
	}
	defer sourceFile.Close()
	source, err := png.Decode(sourceFile)
	if err != nil {
		log.Fatal(err)
	}

	icon := image.NewRGBA(image.Rect(0, 0, canvasSize, canvasSize))
	for y := inset; y < canvasSize-inset; y++ {
		for x := inset; x < canvasSize-inset; x++ {
			if !insideRoundedSquare(x, y) {
				continue
			}
			// A subtle vertical shade prevents the icon from looking like a
			// plain swatch while retaining the supplied Logo's red identity.
			shade := float64(y-inset) / float64(canvasSize-2*inset)
			icon.SetRGBA(x, y, color.RGBA{
				R: uint8(242 - 17*shade),
				G: uint8(49 - 15*shade),
				B: uint8(100 - 12*shade),
				A: 255,
			})
		}
	}

	// Keep the full approved wordmark readable on a launcher tile. The source
	// has a white background; its red, high-saturation pixels become an
	// anti-aliased white mark over the brand-red rounded-square base.
	wordmark := image.NewRGBA(image.Rect(0, 0, canvasSize, canvasSize))
	srcBounds := source.Bounds()
	const markWidth = 880
	markHeight := markWidth * srcBounds.Dy() / srcBounds.Dx()
	markX := (canvasSize - markWidth) / 2
	markY := (canvasSize - markHeight) / 2
	for y := 0; y < markHeight; y++ {
		sy := srcBounds.Min.Y + y*srcBounds.Dy()/markHeight
		for x := 0; x < markWidth; x++ {
			sx := srcBounds.Min.X + x*srcBounds.Dx()/markWidth
			r, g, b, _ := source.At(sx, sy).RGBA()
			max := r
			if g > max {
				max = g
			}
			if b > max {
				max = b
			}
			min := r
			if g < min {
				min = g
			}
			if b < min {
				min = b
			}
			// The source mark has a saturation range around 48,000 (16-bit).
			// This retains its soft edges and ignores the white background.
			if max <= min || r <= g || r <= b {
				continue
			}
			alpha := (max - min) * 255 / 48000
			if alpha > 255 {
				alpha = 255
			}
			// color.RGBA stores premultiplied alpha. Using alpha for each RGB
			// component produces a white mark with the intended edge opacity.
			a := uint8(alpha)
			wordmark.SetRGBA(markX+x, markY+y, color.RGBA{a, a, a, a})
		}
	}
	draw.Draw(icon, icon.Bounds(), wordmark, image.Point{}, draw.Over)

	output, err := os.Create(os.Args[2])
	if err != nil {
		log.Fatal(err)
	}
	defer output.Close()
	if err := png.Encode(output, icon); err != nil {
		log.Fatal(err)
	}
}

func insideRoundedSquare(x, y int) bool {
	min := inset
	max := canvasSize - inset - 1
	if x >= min+radius && x <= max-radius || y >= min+radius && y <= max-radius {
		return true
	}
	cx, cy := min+radius, min+radius
	if x > max-radius {
		cx = max - radius
	}
	if y > max-radius {
		cy = max - radius
	}
	dx, dy := x-cx, y-cy
	return dx*dx+dy*dy <= radius*radius
}
