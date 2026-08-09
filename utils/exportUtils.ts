import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import { Asset } from 'expo-asset';
import { Alert } from 'react-native';

export interface ExportDataPayload {
  groupName: string;
  currencySymbol: string;
  members: any[];
  expenses: any[];
  settlements: any[];
  balances: any[];
  convertAmount: (amount: number, fromCurrency?: string) => number;
  formatAmount: (amount: number) => string;
}

// THE FIX: Updated to precisely match the keys returned by your Supabase Edge Function
const getMemberName = (item: any, role: 'from' | 'to', members: any[]) => {
  // 1. Direct name from expense payers/splits (mapped as `name` in the backend)
  if (item.name) return item.name;
  
  // 2. Direct name from backend settlements query (mapped as `sender_name` and `receiver_name`)
  if (role === 'from' && item.sender_name) return item.sender_name;
  if (role === 'to' && item.receiver_name) return item.receiver_name;

  // Legacy Fallbacks
  if (role === 'from' && item.from_name) return item.from_name;
  if (role === 'to' && item.to_name) return item.to_name;

  // 3. Fallback to ID matching (added user_id to the 'from' role to catch payers)
  const targetId = role === 'from' 
    ? (item.user_id || item.from_user_id || item.payer_id || item.sender_id) 
    : (item.user_id || item.to_user_id || item.payee_id || item.receiver_id);

  if (targetId) {
    const found = members.find(m => m.id === targetId || m.user_id === targetId);
    if (found && found.name) return found.name;
  }

  return 'Someone';
};

export const generateAndShareExport = async (
  exportFormat: 'csv' | 'pdf',
  exportType: 'expenses' | 'settlements' | 'both',
  data: ExportDataPayload
) => {
  try {
    if (exportFormat === 'pdf') {
      await exportToPDF(exportType, data);
    } else {
      await exportToCSV(exportType, data);
    }
  } catch (error: any) {
    console.error("Export error:", error);
    Alert.alert("Export Failed", error.message || "An error occurred while generating the export.");
  }
};

const exportToPDF = async (type: string, data: ExportDataPayload) => {
  let logoBase64 = '';
  try {
    const loadLogo = async () => {
      const [asset] = await Asset.loadAsync(require('../assets/logo-transparent.png'));
      const localUri = asset.localUri || asset.uri;
      if (localUri && localUri.startsWith('file://')) {
        return await FileSystem.readAsStringAsync(localUri, { encoding: FileSystem.EncodingType.Base64 });
      }
      return '';
    };

    logoBase64 = await Promise.race([
      loadLogo(),
      new Promise<string>((_, reject) => setTimeout(() => reject(new Error("Filesystem timeout")), 2000))
    ]);
  } catch (e) {
    console.warn("Could not load logo for PDF", e);
  }

  const logoSrc = logoBase64.startsWith('http') ? logoBase64 : (logoBase64 ? `data:image/png;base64,${logoBase64}` : '');
  const logoImgTag = logoSrc ? `<img src="${logoSrc}" class="logo" />` : '';

  let totalSpent = 0;
  let totalSettled = 0;
  const contributions: Record<string, number> = {};

  data.expenses.forEach(e => {
    const converted = data.convertAmount(Number(e.total_amount), e.currency);
    totalSpent += converted;

    if (e.payers && Array.isArray(e.payers)) {
      e.payers.forEach((p: any) => {
        const pConverted = data.convertAmount(Number(p.amount_paid), e.currency);
        const name = getMemberName(p, 'from', data.members);
        contributions[name] = (contributions[name] || 0) + pConverted;
      });
    }
  });

  data.settlements.forEach(s => {
    const converted = data.convertAmount(Number(s.amount), s.currency);
    totalSettled += converted;
  });

  let topContributor = 'None';
  let topAmount = 0;
  Object.entries(contributions).forEach(([name, amount]) => {
    if (amount > topAmount) {
      topAmount = amount;
      topContributor = name;
    }
  });

  let html = `
    <html>
      <head>
        <style>
          body { font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; color: #0F172A; padding: 20px; }
          .header { display: flex; align-items: center; margin-bottom: 20px; border-bottom: 2px solid #10B981; padding-bottom: 15px; }
          .logo { width: 50px; height: 50px; margin-right: 15px; object-fit: contain; }
          .title-container { display: flex; flex-direction: column; }
          .title { font-size: 32px; font-weight: 800; color: #10B981; letter-spacing: 1px; margin-bottom: 4px; }
          .group-name { font-size: 18px; color: #64748B; font-weight: 500; }
          
          .summary-container { display: flex; justify-content: space-between; background-color: #F8FAFC; padding: 20px; border-radius: 12px; margin-bottom: 30px; border: 1px solid #E2E8F0; }
          .summary-box { display: flex; flex-direction: column; }
          .summary-label { font-size: 12px; text-transform: uppercase; color: #64748B; font-weight: 700; margin-bottom: 4px; }
          .summary-value { font-size: 20px; font-weight: 800; color: #0F172A; }
          
          h2 { color: #334155; font-size: 22px; margin-top: 20px; margin-bottom: 15px; border-bottom: 1px solid #E2E8F0; padding-bottom: 8px; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 30px; font-size: 14px; }
          th, td { border: 1px solid #E2E8F0; padding: 12px; text-align: left; vertical-align: top; }
          th { background-color: #F1F5F9; font-weight: 700; color: #475569; }
          .amount { text-align: right; font-weight: 700; color: #0F172A; white-space: nowrap; }
          .date { white-space: nowrap; color: #64748B; width: 100px; }
          .details { font-size: 12px; color: #64748B; margin-top: 4px; }
        </style>
      </head>
      <body>
        <div class="header">
          ${logoImgTag}
          <div class="title-container">
            <div class="title">Billxer</div>
            <div class="group-name">Financial Report: ${data.groupName}</div>
          </div>
        </div>

        <div class="summary-container">
          <div class="summary-box">
            <span class="summary-label">Total Group Spend</span>
            <span class="summary-value">${data.currencySymbol}${data.formatAmount(totalSpent)}</span>
          </div>
          <div class="summary-box">
            <span class="summary-label">Total Settled</span>
            <span class="summary-value">${data.currencySymbol}${data.formatAmount(totalSettled)}</span>
          </div>
          <div class="summary-box">
            <span class="summary-label">Top Contributor</span>
            <span class="summary-value" style="color: #10B981;">${topContributor}</span>
          </div>
        </div>
  `;

  if ((type === 'expenses' || type === 'both') && data.expenses.length > 0) {
    html += `<h2>Detailed Expenses</h2><table><tr><th class="date">Date</th><th>Description & Details</th><th class="amount">Total</th></tr>`;
    
    data.expenses.forEach(e => {
      const converted = data.convertAmount(Number(e.total_amount), e.currency);
      const formatted = data.formatAmount(converted);
      const dateStr = e.created_at ? new Date(e.created_at).toLocaleDateString() : 'N/A';
      
      let paidByStr = 'Someone';
      if (e.payers && Array.isArray(e.payers)) {
        paidByStr = e.payers.map((p: any) => getMemberName(p, 'from', data.members)).join(', ');
      }

      let splitStr = 'Everyone';
      if (e.splits && Array.isArray(e.splits)) {
        const involvedNames = e.splits
          .filter((s: any) => Number(s.amount_owed) > 0)
          .map((s: any) => getMemberName(s, 'to', data.members));
        
        if (involvedNames.length > 0 && involvedNames.length < data.members.length) {
           splitStr = involvedNames.join(', ');
        }
      }
      
      html += `
        <tr>
          <td class="date">${dateStr}</td>
          <td>
            <strong>${e.description || 'Expense'}</strong><br/>
            <div class="details">Paid by: ${paidByStr}</div>
            <div class="details">Split between: ${splitStr}</div>
          </td>
          <td class="amount">${data.currencySymbol}${formatted}</td>
        </tr>`;
    });
    html += `</table>`;
  }

  if ((type === 'settlements' || type === 'both') && data.settlements.length > 0) {
    html += `<h2>Settlements History</h2><table><tr><th class="date">Date</th><th>Transaction Details</th><th class="amount">Amount</th></tr>`;
    
    data.settlements.forEach(s => {
      const converted = data.convertAmount(Number(s.amount), s.currency);
      const formatted = data.formatAmount(converted);
      const dateStr = s.created_at ? new Date(s.created_at).toLocaleDateString() : 'N/A';
      
      const fromName = getMemberName(s, 'from', data.members);
      const toName = getMemberName(s, 'to', data.members);
      
      html += `
        <tr>
          <td class="date">${dateStr}</td>
          <td>
            <strong>${fromName}</strong> paid <strong>${toName}</strong>
          </td>
          <td class="amount" style="color: #10B981;">${data.currencySymbol}${formatted}</td>
        </tr>`;
    });
    html += `</table>`;
  }

  html += `</body></html>`;

  const { uri } = await Print.printToFileAsync({ html, base64: false });
  
  if (await Sharing.isAvailableAsync()) {
    Sharing.shareAsync(uri, { UTI: 'com.adobe.pdf', mimeType: 'application/pdf', dialogTitle: 'Share Export' }).catch(console.error);
  } else {
    Alert.alert('Error', 'Sharing is not available on this device');
  }
};

const exportToCSV = async (type: string, data: ExportDataPayload) => {
  let csvString = 'Type,Date,Description,Details,Amount\n';

  if (type === 'expenses' || type === 'both') {
    data.expenses.forEach(e => {
      const converted = data.convertAmount(Number(e.total_amount), e.currency);
      const formatted = data.formatAmount(converted);
      const dateStr = e.created_at ? new Date(e.created_at).toLocaleDateString() : 'N/A';
      const desc = (e.description || '').replace(/"/g, '""');
      
      let paidByStr = 'Someone';
      if (e.payers && Array.isArray(e.payers)) {
        paidByStr = e.payers.map((p: any) => getMemberName(p, 'from', data.members)).join(' & ');
      }
      
      csvString += `Expense,${dateStr},"${desc}","Paid by: ${paidByStr}",${data.currencySymbol}${formatted}\n`;
    });
  }

  if (type === 'settlements' || type === 'both') {
    data.settlements.forEach(s => {
      const converted = data.convertAmount(Number(s.amount), s.currency);
      const formatted = data.formatAmount(converted);
      const dateStr = s.created_at ? new Date(s.created_at).toLocaleDateString() : 'N/A';
      
      const fromName = getMemberName(s, 'from', data.members);
      const toName = getMemberName(s, 'to', data.members);
      const desc = `${fromName} paid ${toName}`;
      
      csvString += `Settlement,${dateStr},"${desc}","-",${data.currencySymbol}${formatted}\n`;
    });
  }

  const fileName = `Export_${data.groupName.replace(/\s+/g, '_')}_${Date.now()}.csv`;
  const fileUri = FileSystem.cacheDirectory + fileName;

  await FileSystem.writeAsStringAsync(fileUri, csvString, { encoding: FileSystem.EncodingType.UTF8 });
  
  if (await Sharing.isAvailableAsync()) {
    Sharing.shareAsync(fileUri, { mimeType: 'text/csv', dialogTitle: 'Share Export' }).catch(console.error);
  } else {
    Alert.alert('Error', 'Sharing is not available on this device');
  }
};