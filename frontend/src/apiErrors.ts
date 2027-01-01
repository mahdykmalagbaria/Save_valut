import type { Language } from './api'

// Keep the API's original detail and field names intact for callers. Only format for display.
const hebrew: Record<string, string> = {
  email: 'דוא״ל', password: 'סיסמה', first_name: 'שם פרטי', otp: 'קוד אימות',
  name: 'שם', kind: 'סוג', file: 'קובץ', category: 'קטגוריה', tags: 'תגיות', notes: 'הערות',
  amount: 'סכום', limit: 'תקרה', monthly_income: 'הכנסה חודשית', wallet: 'ארנק', goal: 'יעד חיסכון',
  currency: 'מטבע', rate: 'שער חליפין', source: 'מקור', target: 'יעד', destination: 'ארנק יעד',
  date: 'תאריך', start: 'התחלה', end: 'סיום', start_date: 'תאריך התחלה', target_date: 'תאריך יעד',
  target_amount: 'סכום היעד', monthly_contribution: 'הפקדה חודשית', next_run: 'ההרצה הבאה',
  default_currency: 'מטבע ברירת מחדל', interval_days: 'מרווח בימים', status: 'סטטוס',

  'Email or password is incorrect.': 'כתובת הדוא״ל או הסיסמה שגויה.',
  'Incorrect password.': 'הסיסמה שגויה.',
  'This address is already registered.': 'כתובת הדוא״ל כבר רשומה.',
  'Enter a valid email address.': 'הזינו כתובת דוא״ל תקינה.',
  'Registration is closed.': 'ההרשמה סגורה.',
  'This password is too common.': 'הסיסמה נפוצה מדי.',
  'This password is entirely numeric.': 'הסיסמה מכילה ספרות בלבד.',
  'This link is invalid or has expired.': 'הקישור אינו תקין או שתוקפו פג.',
  'Session expired.': 'תוקף החיבור פג. התחברו מחדש.',
  'Enter a new six-digit authenticator code.': 'הזינו קוד חדש בן שש ספרות מאפליקציית האימות.',
  'Authenticator already configured.': 'אפליקציית האימות כבר הוגדרה.',
  'Start authenticator setup first.': 'תחילה יש להתחיל בהגדרת אפליקציית האימות.',
  'This action is unavailable for demo accounts.': 'הפעולה אינה זמינה בחשבון הדגמה.',
  'Invalid Google credential.': 'פרטי הכניסה דרך Google אינם תקינים.',
  'Verified Google account required.': 'נדרש חשבון Google מאומת.',
  'Google account email has changed.': 'כתובת הדוא״ל של חשבון Google השתנתה.',
  'Use the original sign-in method for this address.': 'השתמשו בשיטת הכניסה המקורית של כתובת זו.',
  'Step down from administration before deleting your account.': 'יש להסיר את הרשאות הניהול לפני מחיקת החשבון.',
  'Choose account status or staff role.': 'בחרו מצב חשבון או הרשאות צוות.',
  'Verify the account before granting staff access.': 'יש לאמת את החשבון לפני מתן הרשאות צוות.',
  'This account is protected.': 'חשבון זה מוגן.',

  'Insufficient balance.': 'אין יתרה מספקת.',
  'Wallet unavailable.': 'הארנק אינו זמין.',
  'Account limit exceeded.': 'הסכום חורג ממגבלת החשבון.',
  'Choose another wallet name.': 'בחרו שם אחר לארנק.',
  'Create another wallet for a different currency.': 'למטבע אחר יש ליצור ארנק נוסף.',
  'Settle the balance first.': 'יש לכסות תחילה את היתרה השלילית.',
  'Empty the wallet before archiving.': 'יש לרוקן את הארנק לפני העברתו לארכיון.',
  'Use the wallet currency.': 'בחרו את מטבע הארנק.',
  'Invalid amount.': 'הסכום אינו תקין.',
  'Use a decimal amount.': 'הזינו סכום עשרוני.',
  'Use a decimal string.': 'הזינו מספר עשרוני.',
  'Use a recurring rule for future records.': 'לרישומים עתידיים יש ליצור כלל קבוע.',
  'This record cannot be reversed.': 'לא ניתן לבטל רשומה זו.',
  'This key was already used with different details.': 'מזהה הבקשה כבר שימש לפעולה עם פרטים אחרים.',
  'Check the destination or savings goal.': 'בדקו את ארנק היעד או את יעד החיסכון.',
  'Choose a different destination.': 'בחרו ארנק יעד אחר.',
  'Choose different currencies.': 'בחרו מטבעות שונים.',
  'Future rates are unavailable.': 'לא ניתן להזין שער חליפין עתידי.',
  'Add an exchange rate for this pair and date first.': 'הוסיפו תחילה שער חליפין לצמד המטבעות ולתאריך שנבחרו.',
  'Converted amount out of range.': 'הסכום לאחר ההמרה חורג מהטווח המותר.',

  'Goal unavailable.': 'יעד החיסכון אינו זמין.',
  'Check the goal currency and start date.': 'בדקו את מטבע היעד ואת תאריך ההתחלה.',
  'Only active goals can receive contributions.': 'אפשר להפקיד רק ליעדי חיסכון פעילים.',
  'Target date precedes the start date.': 'תאריך היעד מוקדם מתאריך ההתחלה.',
  'Choose a future date.': 'בחרו תאריך עתידי.',
  'Currency and start date are fixed.': 'לא ניתן לשנות את המטבע ואת תאריך ההתחלה.',
  'Reach the target before completing this goal.': 'יש להגיע לסכום היעד לפני סימון היעד כהושלם.',
  'Both accounts must be verified and the member must be new to this goal.': 'שני החשבונות צריכים להיות מאומתים. אפשר להזמין רק מי שטרם הצטרפו ליעד.',
  'Other members still have savings. Ask them to release their funds first.': 'למשתתפים אחרים עדיין יש חיסכון ביעד. בקשו מהם למשוך אותו תחילה.',
  'Release the member’s own savings before changing membership.': 'יש למשוך את החיסכון של המשתתף לפני שינוי החברות.',
  'Release your shared goal contributions before deleting your account.': 'משכו את ההפקדות שלכם מהיעדים המשותפים לפני מחיקת החשבון.',
  'Resume this challenge to check in.': 'הפעילו מחדש את האתגר כדי לסמן ביצוע.',
  'Enter a percentage up to 100.': 'הזינו אחוז שאינו עולה על 100.',
  'Savings rules need a goal in the wallet currency.': 'לכלל חיסכון דרוש יעד במטבע הארנק.',
  'Choose a date in the next 100 years, starting today.': 'בחרו תאריך החל מהיום ועד מאה שנים מהיום.',
  'Choose valid dates in chronological order.': 'בחרו תאריכים תקינים לפי הסדר.',
  'Choose up to ten years at once.': 'בחרו טווח של עד עשר שנים.',

  'Maximum upload size is 5 MB.': 'ניתן להעלות קובץ בגודל של עד 5 מגה־בייט.',
  'Maximum image size is 16 megapixels.': 'גודל התמונה המרבי הוא 16 מגה־פיקסל.',
  'Upload a valid JPEG, PNG or WebP image.': 'העלו תמונה תקינה מסוג JPEG, PNG או WebP.',
  'Future expenses cannot be imported.': 'לא ניתן לייבא הוצאות עתידיות.',
  'Expected columns: date,amount,category,notes': 'השתמשו בעמודות date,amount,category,notes',
  'Check the column count and the 500 row limit.': 'בדקו את מספר העמודות ואת מגבלת 500 השורות.',
  'No expense rows.': 'לא נמצאו שורות הוצאה.',
  'Invalid UTF-8 CSV file.': 'נדרש קובץ CSV תקין בקידוד UTF-8.',
  'AI explanation unavailable or consent missing.': 'ההסבר אינו זמין או שחסר אישור.',
  'Refresh the preview and confirm again.': 'רעננו את התצוגה המקדימה ואשרו שוב.',
  'Totals changed. Review the new preview.': 'הסכומים השתנו. בדקו את התצוגה המקדימה החדשה.',
  'AI explanation unavailable.': 'ההסבר אינו זמין כעת.',

  'This field is required.': 'זהו שדה חובה.',
  'This field may not be blank.': 'אין להשאיר שדה זה ריק.',
  'This field may not be null.': 'יש להזין ערך בשדה זה.',
  'A valid number is required.': 'הזינו מספר תקין.',
  'A valid integer is required.': 'הזינו מספר שלם.',
  'Not found.': 'הרשומה לא נמצאה.',
  'You do not have permission to perform this action.': 'אין לכם הרשאה לבצע פעולה זו.',
  'Authentication credentials were not provided.': 'יש להתחבר כדי לבצע פעולה זו.',
  'Request failed': 'הבקשה נכשלה.',
  'Internal Server Error': 'אירעה שגיאה בשרת. נסו שוב מאוחר יותר.',
}

const patterns: [RegExp, string][] = [
  [/^Row (\d+)$/, 'שורה $1'],
  [/^Ensure this value is greater than or equal to ([\d.-]+)\.$/, 'הזינו ערך של $1 לפחות.'],
  [/^Ensure this value is less than or equal to ([\d.-]+)\.$/, 'הזינו ערך שאינו עולה על $1.'],
  [/^Ensure that there are no more than (\d+) decimal places\.$/, 'הזינו עד $1 ספרות אחרי הנקודה.'],
  [/^Ensure this field has no more than (\d+) characters\.$/, 'הזינו עד $1 תווים.'],
  [/^This password is too short\. It must contain at least (\d+) characters\.$/, 'הסיסמה צריכה להכיל לפחות $1 תווים.'],
  [/^The password is too similar to the .+\.$/, 'הסיסמה דומה מדי לפרטי החשבון.'],
  [/^Date has wrong format\..+$/, 'הזינו תאריך בתבנית YYYY-MM-DD.'],
  [/^Request was throttled\. Expected available in (\d+) seconds?\.$/, 'נשלחו יותר מדי בקשות. נסו שוב בעוד $1 שניות.'],
]

function translate(value: string): string {
  if (Object.hasOwn(hebrew, value)) return hebrew[value]
  for (const [pattern, replacement] of patterns) {
    if (pattern.test(value)) return value.replace(pattern, replacement)
  }
  return value
}

export function formatApiError(data: unknown, language: Language, fallback: string) {
  const display = (value: string) => language === 'he' ? translate(value) : value
  function details(value: unknown): string {
    if (Array.isArray(value)) return value.map(details).join(' ')
    if (typeof value === 'object' && value) {
      return Object.entries(value).map(([key, nested]) => {
        const prefix = ['detail', 'error', 'non_field_errors'].includes(key) ? '' : display(key) + ': '
        return prefix + details(nested)
      }).join(' ')
    }
    return display(String(value ?? ''))
  }
  return details(data) || display(fallback)
}
