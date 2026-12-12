const PDFDocument = require('pdfkit');

// pdfkit's built-in fonts have no rupee sign, so amounts are written as "INR 1,000.00".
const money = (paise) => `INR ${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dateText = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });

/** Builds a GST-style invoice PDF and resolves with a Buffer. */
function generateInvoicePdf({ payment, therapist }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: `Invoice ${payment.invoiceNumber}`, Author: 'Unfazed' } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const inv = payment.invoice || {};
    const hasGst = Boolean(inv.gstin) && inv.gstRateBps > 0;
    const seller = inv.legalName || therapist.name;

    doc.fontSize(22).font('Helvetica-Bold').fillColor('#12312d').text(hasGst ? 'TAX INVOICE' : 'INVOICE / BILL OF SUPPLY', 50, 50);
    doc.fontSize(10).font('Helvetica').fillColor('#55645f').text('Issued through Unfazed', 50, 78);

    doc.fillColor('#1b2422').fontSize(10).font('Helvetica-Bold').text('Invoice no.', 380, 52).font('Helvetica').text(payment.invoiceNumber, 450, 52);
    doc.font('Helvetica-Bold').text('Date', 380, 68).font('Helvetica').text(dateText(payment.paidAt), 450, 68);
    doc.font('Helvetica-Bold').text('Payment ID', 380, 84).font('Helvetica').text(payment.gatewayTransactionId || '-', 450, 84, { width: 110 });

    doc.moveTo(50, 120).lineTo(545, 120).strokeColor('#d8e3df').stroke();

    doc.font('Helvetica-Bold').fontSize(9).fillColor('#55645f').text('FROM', 50, 135).text('BILLED TO', 320, 135);
    doc.font('Helvetica-Bold').fontSize(11).fillColor('#1b2422').text(seller, 50, 150, { width: 240 });
    doc.font('Helvetica').fontSize(10).text([inv.address, inv.gstin ? `GSTIN: ${inv.gstin}` : null].filter(Boolean).join('\n') || ' ', 50, doc.y + 2, { width: 240 });
    doc.font('Helvetica-Bold').fontSize(11).text(inv.clientName || '-', 320, 150, { width: 225 });
    doc.font('Helvetica').fontSize(10).text(inv.clientEmail || '', 320, doc.y + 2, { width: 225 });

    // line item table
    const top = 250;
    doc.rect(50, top, 495, 24).fill('#12312d');
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(10).text('Description', 60, top + 7).text('Amount', 440, top + 7, { width: 95, align: 'right' });
    doc.fillColor('#1b2422').font('Helvetica').text(payment.description, 60, top + 38, { width: 360 });
    doc.text(money(hasGst ? inv.taxableValuePaise : payment.amountPaise), 440, top + 38, { width: 95, align: 'right' });

    let y = top + 80;
    const line = (label, value, bold = false) => {
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? 12 : 10).fillColor('#1b2422');
      doc.text(label, 300, y, { width: 130 }).text(value, 440, y, { width: 95, align: 'right' });
      y += bold ? 24 : 18;
    };
    doc.moveTo(300, y - 8).lineTo(545, y - 8).strokeColor('#d8e3df').stroke();
    if (hasGst) {
      const half = Math.floor(inv.gstPaise / 2);
      const rate = (inv.gstRateBps / 200).toString();
      line('Taxable value', money(inv.taxableValuePaise));
      line(`CGST @ ${rate}%`, money(half));
      line(`SGST @ ${rate}%`, money(inv.gstPaise - half));
    }
    line('Total paid', money(payment.amountPaise), true);

    doc.font('Helvetica').fontSize(9).fillColor('#55645f');
    doc.text(hasGst ? 'Amount shown is inclusive of GST.' : 'GST is not charged on this invoice.', 50, y + 30, { width: 495 });
    doc.text('This is a computer-generated invoice and does not need a signature.', 50, y + 46, { width: 495 });
    doc.end();
  });
}

module.exports = { generateInvoicePdf };
