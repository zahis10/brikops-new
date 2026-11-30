import React from 'react';
import { defectNumber } from '../utils/defectNumber';

// "#12" next to a defect, wherever defects are listed. Renders nothing for a defect without a number.
const DefectNumber = ({ task, className = '' }) => {
  const text = defectNumber(task);
  if (!text) return null;
  return (
    <span dir="ltr" className={`flex-shrink-0 text-xs font-semibold tabular-nums text-slate-600 ${className}`}>
      {text}
    </span>
  );
};

export default DefectNumber;
