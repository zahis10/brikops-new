// The row "מי שחסמתי" of the admin page (components/admin/AssistantBlockedRow.jsx): its words. Pure — no React, no network.
// The blocked are the users the super admin closed the AI model for while its switch stands on "כולם" (#676): they keep Viola herself, with her fixed rules.
export const blockedLine = (count) => {
  const n = Number.isInteger(count) && count > 0 ? count : 0;
  if (n === 0) return 'אף אחד לא חסום';
  return n === 1 ? 'חסום אחד · אצלו ויולה עובדת בלי AI' : `${n} חסומים · אצלם ויולה עובדת בלי AI`;
};

// The list he blocks from is the list the chosen managers are chosen from (AssistantChosenPicker.jsx); these words come in the place of its own.
export const BLOCK_WORDS = {
  title: 'חסימת משתמש',
  hint: 'לוחצים על שם כדי לחסום. שום הודעה לא נשלחת אליו.',
  pick: 'חסימה',
  picked: 'חסום',
  full: 'הרשימה מלאה. כדי לחסום עוד מישהו צריך קודם לשחרר מישהו.',
};
