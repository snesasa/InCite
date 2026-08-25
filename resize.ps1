Add-Type -AssemblyName System.Drawing
$imgPath = 'd:\incite\public\icons\insight 1.png'
$img = [System.Drawing.Image]::FromFile($imgPath)

function Resize-Image {
    param($size, $outPath)
    $bmp = new-object System.Drawing.Bitmap $size, $size
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
    $g.DrawImage($img, 0, 0, $size, $size)
    $g.Dispose()
    $bmp.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
}

Resize-Image 128 'd:\incite\public\icons\icon128.png'
Resize-Image 48 'd:\incite\public\icons\icon48.png'
Resize-Image 16 'd:\incite\public\icons\icon16.png'

$img.Dispose()
Write-Output 'Images resized successfully'
