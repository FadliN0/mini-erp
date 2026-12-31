import Image from 'next/image';
import { fmtDateID } from '@/lib/format';

export type PurchasePrintVendor = {
  id: string;
  name: string;
  contact_person: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  npwp: string | null;
  payment_terms: string | null;
};

export type PurchasePrintItem = {
  id: string;
  part_code: string;
  sub_code: string | null;
  part_name: string;
  unit: string;
  qty: number;
  unit_price: number;
  total_price: number;
};

export type PurchaseOrderPrintSheetProps = {
  poNumber: string;
  purchaseDate: string;
  vendor: PurchasePrintVendor | null;
  soNumber: string | null;
  subtotal: number;
  ppnRate: number;
  ppnAmount: number;
  grandTotal: number;
  notes: string | null;
  recordedBy: string | null;
  items: PurchasePrintItem[];
};

const tdBase: React.CSSProperties = {
  padding: '2px 0',
  verticalAlign: 'top',
  fontSize: 11,
};
const tdLabel: React.CSSProperties = {
  ...tdBase,
  width: 66,
  whiteSpace: 'nowrap',
};
const tdColon: React.CSSProperties = { ...tdBase, width: 10, paddingRight: 6 };
const tdValue: React.CSSProperties = { ...tdBase };
const thStyle: React.CSSProperties = {
  border: '1px solid #bbb',
  padding: '6px 6px',
  textAlign: 'center',
  background: '#ffffff',
  color: '#000000',
  fontWeight: 700,
  fontSize: 11,
};
const tdItem: React.CSSProperties = {
  border: '1px solid #bbb',
  padding: '5px 6px',
  fontSize: 11,
  verticalAlign: 'middle',
};
const wrapCell: React.CSSProperties = {
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
  minWidth: 0,
};

function fmtIdrNumber(n: number): string {
  return Math.round(n || 0).toLocaleString('id-ID');
}

export default function PurchaseOrderPrintSheet({
  poNumber,
  purchaseDate,
  vendor,
  soNumber,
  subtotal,
  ppnRate,
  ppnAmount,
  grandTotal,
  notes,
  recordedBy,
  items,
}: PurchaseOrderPrintSheetProps) {
  const hasPpn = ppnAmount > 0;
  const hasSubcode = items.some((item) => Boolean(item.sub_code?.trim()));
  const totalColSpan = hasSubcode ? 7 : 6;

  return (
    <div
      className="mx-auto bg-white text-black shadow-md print:shadow-none"
      style={{
        width: '210mm',
        minHeight: '297mm',
        padding: '12mm 14mm',
        fontFamily: 'Arial, Helvetica, sans-serif',
        boxSizing: 'border-box',
      }}
    >
      {/* ── KOP PERUSAHAAN ── */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-start',
          gap: 6,
          marginBottom: 6,
        }}
      >
        <div style={{ flexShrink: 0 }}>
          <Image
            src="/logo1.png"
            alt="CV. HJP Logo"
            width={110}
            height={60}
            priority
            style={{ width: '110px', height: 'auto', objectFit: 'contain' }}
          />
        </div>
        <div>
          <div
            style={{
              fontSize: 12,
              fontWeight: 700,
              color: '#1a1a1a',
              textTransform: 'uppercase',
              marginBottom: 2,
            }}
          >
            CV HARMONISINDO JAYA PART
          </div>
          <div style={{ fontSize: 10, color: '#444', lineHeight: 1.55 }}>
            SOHO CAPITAL lantai. 32 unit 7 Jl. Letjen S. Parman
            <br />
            Kav. 28, Kelurahan Tanjung Duren Selatan
            <br />
            Kec. Grogol Petamburan, Jakarta Barat
          </div>
        </div>
      </div>

      {/* ── BANNER PURCHASE ORDER ── */}
      <div
        className="print-banner-blue print-keep-bg"
        style={
          {
            backgroundColor: '#487bc8',
            boxShadow: 'inset 0 0 0 1000px #487bc8',
            color: '#000000',
            textAlign: 'center',
            padding: '4px 0',
            marginBottom: 10,
            WebkitPrintColorAdjust: 'exact',
            printColorAdjust: 'exact',
          } as React.CSSProperties
        }
      >
        <span style={{ fontSize: 17, fontWeight: 700, letterSpacing: 1 }}>
          Purchase Order
        </span>
      </div>

      {/* ── INFO VENDOR (KIRI) & INFO PO (KANAN) ── */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          gap: 24,
          marginBottom: 12,
        }}
      >
        <table style={{ width: '55%', borderCollapse: 'collapse' }}>
          <tbody>
            <tr>
              <td style={tdLabel}>To Vendor</td>
              <td style={tdColon}>:</td>
              <td style={{ ...tdValue, fontWeight: 700 }}>
                {vendor?.name || '-'}
              </td>
            </tr>
            {vendor?.address && (
              <tr>
                <td style={tdLabel}>Address</td>
                <td style={tdColon}>:</td>
                <td style={{ ...tdValue, whiteSpace: 'pre-line' }}>
                  {vendor.address}
                </td>
              </tr>
            )}
            {vendor?.npwp && (
              <tr>
                <td style={tdLabel}>NPWP</td>
                <td style={tdColon}>:</td>
                <td style={tdValue}>{vendor.npwp}</td>
              </tr>
            )}
            {vendor?.contact_person && (
              <tr>
                <td style={tdLabel}>Attn</td>
                <td style={tdColon}>:</td>
                <td style={tdValue}>{vendor.contact_person}</td>
              </tr>
            )}
            {vendor?.phone && (
              <tr>
                <td style={tdLabel}>Phone</td>
                <td style={tdColon}>:</td>
                <td style={tdValue}>{vendor.phone}</td>
              </tr>
            )}
          </tbody>
        </table>

        <table style={{ width: '42%', borderCollapse: 'collapse' }}>
          <tbody>
            <tr>
              <td style={tdLabel}>PO No</td>
              <td style={tdColon}>:</td>
              <td style={{ ...tdValue, fontWeight: 700 }}>{poNumber}</td>
            </tr>
            <tr>
              <td style={tdLabel}>Date</td>
              <td style={tdColon}>:</td>
              <td style={tdValue}>{fmtDateID(purchaseDate)}</td>
            </tr>
            {vendor?.payment_terms && (
              <tr>
                <td style={tdLabel}>Terms</td>
                <td style={tdColon}>:</td>
                <td style={tdValue}>{vendor.payment_terms}</td>
              </tr>
            )}
            {soNumber && (
              <tr>
                <td style={tdLabel}>Ref. SO</td>
                <td style={tdColon}>:</td>
                <td style={{ ...tdValue, fontWeight: 600 }}>{soNumber}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* ── TABEL ITEM ── */}
      <table
        style={{
          width: '100%',
          borderCollapse: 'collapse',
          marginBottom: 10,
          tableLayout: 'fixed',
        }}
      >
        <colgroup>
          {hasSubcode ? (
            <>
              <col style={{ width: 26 }} />
              <col style={{ width: 96 }} />
              <col style={{ width: 68 }} />
              <col />
              <col style={{ width: 36 }} />
              <col style={{ width: 34 }} />
              <col style={{ width: 110 }} />
              <col style={{ width: 120 }} />
            </>
          ) : (
            <>
              <col style={{ width: 32 }} />
              <col style={{ width: 120 }} />
              <col />
              <col style={{ width: 34 }} />
              <col style={{ width: 36 }} />
              <col style={{ width: 110 }} />
              <col style={{ width: 120 }} />
            </>
          )}
        </colgroup>
        <thead>
          <tr>
            <th style={thStyle}>No</th>
            <th style={thStyle}>Part Code</th>
            {hasSubcode ? (
              <th style={{ ...thStyle, ...wrapCell }}>Subcode</th>
            ) : null}
            <th style={thStyle}>Description</th>
            <th style={thStyle} colSpan={2}>
              Qty
            </th>
            <th style={thStyle}>Unit Price (IDR)</th>
            <th style={thStyle}>Amount (IDR)</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, idx) => (
            <tr key={item.id} style={{ pageBreakInside: 'avoid' }}>
              <td style={{ ...tdItem, textAlign: 'center' }}>{idx + 1}</td>
              <td
                style={{ ...tdItem, ...wrapCell, fontWeight: 600 }}
                className="whitespace-normal break-words"
              >
                <div>{item.part_code}</div>
              </td>
              {hasSubcode ? (
                <td
                  style={{ ...tdItem, ...wrapCell, textAlign: 'center' }}
                  className="whitespace-normal break-words"
                >
                  {item.sub_code?.trim() || '-'}
                </td>
              ) : null}
              <td style={{ ...tdItem, ...wrapCell }}>
                <div style={{ lineHeight: 1.35 }}>{item.part_name}</div>
              </td>
              <td
                style={{
                  ...tdItem,
                  padding: hasSubcode ? '5px 3px' : tdItem.padding,
                  textAlign: 'center',
                  whiteSpace: 'nowrap',
                }}
              >
                {item.qty}
              </td>
              <td
                style={{
                  ...tdItem,
                  padding: hasSubcode ? '5px 3px' : tdItem.padding,
                  textAlign: 'center',
                  whiteSpace: 'nowrap',
                }}
              >
                {item.unit}
              </td>
              <td style={{ ...tdItem, whiteSpace: 'nowrap' }}>
                <div
                  style={{ display: 'flex', justifyContent: 'space-between' }}
                >
                  <span>Rp.</span>
                  <span>{fmtIdrNumber(item.unit_price)}</span>
                </div>
              </td>
              <td style={{ ...tdItem, whiteSpace: 'nowrap' }}>
                <div
                  style={{ display: 'flex', justifyContent: 'space-between' }}
                >
                  <span>Rp.</span>
                  <span>{fmtIdrNumber(item.total_price)}</span>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          {hasPpn && (
            <>
              <tr style={{ pageBreakInside: 'avoid' }}>
                <td
                  colSpan={totalColSpan}
                  style={{
                    ...tdItem,
                    textAlign: 'right',
                    fontWeight: 600,
                  }}
                >
                  Subtotal
                </td>
                <td style={{ ...tdItem, whiteSpace: 'nowrap' }}>
                  <div
                    style={{ display: 'flex', justifyContent: 'space-between' }}
                  >
                    <span>Rp.</span>
                    <span>{fmtIdrNumber(subtotal)}</span>
                  </div>
                </td>
              </tr>
              <tr style={{ pageBreakInside: 'avoid' }}>
                <td
                  colSpan={totalColSpan}
                  style={{
                    ...tdItem,
                    textAlign: 'right',
                    fontWeight: 600,
                  }}
                >
                  PPN ({ppnRate}%)
                </td>
                <td style={{ ...tdItem, whiteSpace: 'nowrap' }}>
                  <div
                    style={{ display: 'flex', justifyContent: 'space-between' }}
                  >
                    <span>Rp.</span>
                    <span>{fmtIdrNumber(ppnAmount)}</span>
                  </div>
                </td>
              </tr>
            </>
          )}
          <tr style={{ pageBreakInside: 'avoid' }}>
            <td
              colSpan={totalColSpan}
              style={{
                ...tdItem,
                textAlign: 'right',
                fontWeight: 700,
                backgroundColor: '#f8fafc',
              }}
            >
              Grand Total
            </td>
            <td
              style={{
                ...tdItem,
                fontWeight: 700,
                whiteSpace: 'nowrap',
                backgroundColor: '#f8fafc',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Rp.</span>
                <span>{fmtIdrNumber(grandTotal)}</span>
              </div>
            </td>
          </tr>
        </tfoot>
      </table>

      {/* ── CATATAN & TANDA TANGAN PERUSAHAAN ── */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: 24,
          marginTop: 18,
          pageBreakInside: 'avoid',
        }}
      >
        <div style={{ width: '58%', fontSize: 10.5, color: '#333' }}>
          {notes && (
            <div>
              <div style={{ fontWeight: 700, marginBottom: 3 }}>Notes:</div>
              <div style={{ whiteSpace: 'pre-line', lineHeight: 1.45 }}>
                {notes}
              </div>
            </div>
          )}
        </div>

        <div style={{ width: '36%', textAlign: 'center', fontSize: 11 }}>
          <div>Hormat kami,</div>
          <div style={{ fontWeight: 700, marginTop: 2 }}>
            CV HARMONISINDO JAYA PART
          </div>
          <div style={{ height: 64 }} />
          <div
            style={{
              borderTop: '1px solid #333',
              paddingTop: 4,
              fontWeight: 700,
            }}
          >
            {recordedBy || 'Purchasing'}
          </div>
        </div>
      </div>
    </div>
  );
}
