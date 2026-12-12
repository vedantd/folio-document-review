"""Generate a reproducible, entirely fictional document corpus. Python 3.12 + reportlab."""
from pathlib import Path
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.colors import HexColor
from reportlab.lib.utils import ImageReader
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import Paragraph
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parents[1] / 'dist' / 'samples'
OUT.mkdir(exist_ok=True, parents=True)
W,H = 612,792
INK, TEAL, BODY, SLATE, LINE = '#192e37','#176c62','#31414b','#566471','#cedbd9'
NAVY, MINT = '#214440', '#ecf6f1'

class Page:
    def __init__(self, canvas):
        self.c = canvas

    def text(self, x, y, text, size=12, color=BODY, font='Helvetica', align='left'):
        self.c.setFont(font, size)
        self.c.setFillColor(HexColor(color))
        method = {'left':self.c.drawString,'center':self.c.drawCentredString,'right':self.c.drawRightString}
        method[align](x,H-y,text)

    def rule(self,x,y,x2,y2=None,color=LINE,width=.8):
        self.c.setLineWidth(width)
        self.c.setStrokeColor(HexColor(color))
        self.c.line(x,H-y,x2,H-(y if y2 is None else y2))

    def paragraph(self,y,content):
        p=Paragraph(content,ParagraphStyle('p', fontName='Helvetica',fontSize=13.5,leading=21,textColor=HexColor(BODY)))
        _,height=p.wrap(516,300)
        p.drawOn(self.c,48,H-y-height)

    def header(self,n,total,bad_id=False):
        c=self.c
        # Three leaves drawn as curves, all embedded on the page.
        for x,y,deg,color in [(67,64,0,'#196657'),(65,69,48,'#6da485'),(69,69,-48,'#44978e')]:
            c.saveState()
            c.translate(x,H-y)
            c.rotate(deg)
            path=c.beginPath()
            path.moveTo(0,0)
            path.curveTo(-9,8,-7,19,0,26)
            path.curveTo(8,17,8,10,0,0)
            c.setFillColor(HexColor(color))
            c.drawPath(path,fill=1,stroke=0)
            c.restoreState()
        self.text(95,54,'Cedar Grove',21,NAVY,'Times-Bold')
        self.text(96,69,'P E D I A T R I C   T H E R A P Y',8.25,TEAL,'Helvetica-Bold')
        self.text(564,48,'Patient: Maya Chen',12.5,INK,'Helvetica-Bold','right')
        self.text(564,67,'Member ID: NS-4827'+('91' if bad_id else '19'),12,SLATE,'Helvetica','right')
        self.rule(48,87,564,color=TEAL,width=1.25)
        self.rule(48,741,564)
        self.text(48,762,'Cedar Grove Pediatric Therapy     /     Synthetic record',10,SLATE)
        self.text(564,762,f'Page {n} of {total}',10,SLATE,align='right')

    def title(self,heading,subtitle):
        self.text(48,132,heading,30,INK,'Times-Bold')
        self.text(48,157,subtitle,13,SLATE)

    def section(self,y,title):
        self.text(48,y,title,16,TEAL,'Helvetica-Bold')

    def row(self,y,label,value):
        self.text(48,y,label,13,SLATE)
        self.text(249,y,value,13.5,INK,'Helvetica-Bold')
        self.rule(48,y+13,564)

    def chart(self,labeled=False,hidden=False):
        self.section(205,'Goal progress')
        self.text(48,228,'Independent responses across eight sessions',12.5,SLATE)
        c=self.c
        x0,x1,base,top = 93,549,403,252
        for i in range(5):
            y=base-i*(base-top)/4
            self.text(82,y+4,f'{i*25}%',11,SLATE,align='right')
            self.rule(x0,y,x1,color='#d6dfde')
        coords=[(x0+(x1-x0)*i/7,base-v*(base-top)/100) for i,v in enumerate([21,38,34,56,51,69,75,89])]
        p=c.beginPath()
        p.moveTo(x0,H-base)
        for x,y in coords: p.lineTo(x,H-y)
        p.lineTo(x1,H-base)
        p.close()
        c.saveState()
        c.clipPath(p,stroke=0)
        c.linearGradient(x0,H-top,x0,H-base,[HexColor('#b6e6d8'),HexColor('#f3faf7')])
        c.restoreState()
        self.rule(x0,base,x1,color='#788e90',width=1.1)
        for (x,y),(x2,y2) in zip(coords,coords[1:]):
            self.rule(x,y,x2,y2,color='#168573',width=2.8)
        for i,(x,y) in enumerate(coords):
            c.setFillColor(HexColor('#ffffff'))
            c.setStrokeColor(HexColor('#168573'))
            c.setLineWidth(2.6)
            c.circle(x,H-y,4.2,fill=1,stroke=1)
            self.text(x,422,f'Wk {i+1}',11.5,SLATE,align='center')
        if hidden:
            # Simulate a bad OCR/search layer. This is selectable text but it
            # paints no pixels. A string search alone would accept the chart.
            label=c.beginText(276,H-448)
            label.setFont('Helvetica-Bold',12)
            label.setTextRenderMode(3)
            label.textOut('Treatment week')
            label.setTextRenderMode(0)
            c.drawText(label)
        elif labeled:
            self.text((x0+x1)/2,448,'Treatment week',12,INK,'Helvetica-Bold','center')
        self.rule(48,472,564)
        self.section(509,'Clinical observations')
        self.paragraph(524,'Maya used her communication cards independently during structured play. Sessions progressed from a single request to a choice of three activities. The team recorded responses at the end of each visit.')
        self.section(635,'Next steps')
        self.paragraph(650,'Continue collecting weekly observations across home and clinic settings. Review progress with the family at the end of the cycle.')

    def sign(self,signature=True):
        self.section(564,'Clinician attestation')
        self.paragraph(580,'I reviewed the observations and the accompanying plan with the care team and family.')
        if signature:
            self.text(48,668,'Electronically signed by: Robin Ellis, BCBA',14,TEAL,'Helvetica-Bold')
            self.text(48,690,'Signed on: 2026-11-24',12,SLATE)
        else:
            self.text(48,668,'Signature: unsigned',14,INK,'Helvetica-Bold')

def make(stem, total, fixed=False):
    c=Canvas(str(OUT/(stem+'.pdf')),pagesize=(W,H),invariant=True,pageCompression=1)
    c.setTitle('Cedar Grove | '+stem.replace('-',' ').title())
    c.setAuthor('Folio synthetic examples')
    p=Page(c)
    for n in range(1,total+1):
        if total==120 and n==41:
            # No text layer. A raster page intentionally exercises the abstention branch.
            img=Image.new('RGB',(765,990),'#faf9f6')
            d=ImageDraw.Draw(img)
            d.text((60,58),'Cedar Grove  /  Scanned progress note',fill=INK,font_size=27)
            d.text((60,130),'Photocopy  •  Session 41',fill=SLATE,font_size=18)
            for i in range(7):
                d.line((60,230+i*55,690,230+i*55),fill=LINE,width=2)
            d.text((60,205),'See original notes for session detail.',fill='#646473',font_size=19)
            c.drawImage(ImageReader(img),0,0,width=W,height=H)
        else:
            p.header(n,total,n==2 and total==3 and not fixed)
            if n==1 and total==3:
                p.title('ABA Treatment Plan','Progress report    /    September 1 – October 27, 2026')
                p.chart(fixed,hidden=stem=="hidden-title")
            elif total==1:
                p.title('Referral','Behavioral services    /    August 3, 2026')
                p.section(210,'Referral details')
                for i, t in enumerate([('Requested service:','ABA therapy'),('Diagnosis:','F84.0'),('Valid until:','2026-11-30')]):
                    p.row(254+i*48,*t)
                p.section(430,'Reason for referral')
                p.paragraph(447,'The family has requested an evaluation of communication skills during group activities. The intake team will coordinate scheduling.')
                p.sign(False)
            elif total==3 and n==2:
                p.title('Plan details','Applied behavior analysis    /    Outpatient services')
                p.section(210,'Treatment summary')
                for i,t in enumerate([('Diagnosis:','F84.0'),('Requested service:','ABA therapy'),('Start date:','2026-09-01'),('Valid until:','2027-02-28'),('Frequency:','3 sessions per week')]):
                    p.row(253+i*49,*t)
                p.section(546,'Family participation')
                p.paragraph(565,'A caregiver will attend a monthly session to review the communication plan and share observations from home.')
            elif total==3:
                p.title('Care team review','Review period ending October 27, 2026')
                p.section(211,'Plan goals')
                p.paragraph(229,'The team will track independent requests, responses to choices, and participation in group activities. Each goal has a baseline and a scheduled review date.')
                p.section(365,'Coordination')
                p.paragraph(383,'The supervising clinician will review weekly progress and discuss any adjustments with the family.')
                p.sign()
            else:
                p.title('Diagnostic report',f'Longitudinal record    /    Visit {n:03d}')
                p.section(211,'Session observations')
                p.paragraph(230,f'The care team documented {3+n%7} independent requests during structured play and reviewed the visit with a caregiver. This entry is part of the longitudinal assessment.')
                if n==4: p.row(395,'Diagnosis:','F80.0')
                if n==103: p.row(395,'Valid until:','2027-05-31')
                if n==120: p.sign()
        c.showPage()
    c.save()

if __name__=='__main__':
    make('treatment-plan',3)
    make('corrected-plan',3,True)
    make('hidden-title',3,True)
    make('referral',1)
    make('diagnostic-report',120)
