/** 반납일이 지난 대출을 찾는다. */
export function findOverdue(loans, today) {
  return loans.filter((loan) => loan.dueDate < today);
}

export function createMessage(loan) {
  return `${loan.title}의 반납일이 지났습니다.`;
}
