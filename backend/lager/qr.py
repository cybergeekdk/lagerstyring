"""QR-koder og PDF-etiketter til varer."""
import io

import qrcode
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas


def qr_png(tekst: str, box_size: int = 10) -> bytes:
    qr = qrcode.QRCode(
        error_correction=qrcode.constants.ERROR_CORRECT_M, box_size=box_size, border=2
    )
    qr.add_data(tekst)
    qr.make(fit=True)
    buf = io.BytesIO()
    qr.make_image(fill_color="black", back_color="white").save(buf, format="PNG")
    return buf.getvalue()


def etiketter_pdf(varer) -> bytes:
    """A4-ark med 3 x 8 etiketter (70 x 37 mm): QR-kode, navn og kode."""
    kolonner, rækker = 3, 8
    bredde, højde = 70 * mm, 37 * mm
    side_b, side_h = A4
    margen_x = (side_b - kolonner * bredde) / 2
    margen_y = (side_h - rækker * højde) / 2

    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    c.setTitle("QR-etiketter")
    pr_side = kolonner * rækker
    for i, vare in enumerate(varer):
        if i and i % pr_side == 0:
            c.showPage()
        pos = i % pr_side
        kol, række = pos % kolonner, pos // kolonner
        x = margen_x + kol * bredde
        y = side_h - margen_y - (række + 1) * højde

        qr_str = højde - 6 * mm
        billede = ImageReader(io.BytesIO(qr_png(vare.kode)))
        c.drawImage(billede, x + 3 * mm, y + 3 * mm, qr_str, qr_str)

        tekst_x = x + qr_str + 5 * mm
        maks = bredde - qr_str - 8 * mm
        c.setFont("Helvetica-Bold", 10)
        navn = vare.navn
        while navn and c.stringWidth(navn, "Helvetica-Bold", 10) > maks:
            navn = navn[:-1]
        if navn != vare.navn:
            navn = navn[:-1] + "…"
        c.drawString(tekst_x, y + højde / 2 + 2 * mm, navn)
        c.setFont("Courier", 9)
        c.drawString(tekst_x, y + højde / 2 - 4 * mm, vare.kode)
        sted = " · ".join(
            x for x in (vare.lokation.navn if vare.lokation_id else "", vare.placering) if x
        )
        if sted:
            c.setFont("Helvetica", 8)
            c.drawString(tekst_x, y + højde / 2 - 9 * mm, sted[:34])
    c.save()
    return buf.getvalue()
