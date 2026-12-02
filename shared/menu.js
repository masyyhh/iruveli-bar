// Prices are integer minor units, transcribed from the Raalhu Bar Beverage Menu.
export const beverageSections = [
 ['Signature Mocktails', [
  ['Shift Starter', 300, 'Passion fruit, orange juice and fresh lime, topped with Red Bull'],
  ['Raalhu Wave', 300, 'Mango and coconut with pineapple juice and a squeeze of lime'],
  ['Team Spirit', 300, 'Strawberry, fresh basil and lime, topped with Sprite'],
  ['Night Shift', 300, 'Blueberry, cranberry juice, fresh mint and lime, topped with soda'],
  ['Day Off', 300, 'Peach, guava juice, fresh orange and mint, topped with bitter lemon'],
 ]],
 ['Zero Proof Classics', [
  ['Virgin Long Island Iced Tea', 300, 'Iced tea, fresh lime and orange juice, topped with Coke'],
  ['Virgin Mojito', 300, 'Fresh mint, lime and sugar, topped with soda'],
  ['Virgin Piña Colada', 300, 'Coconut and pineapple juice, blended with ice'],
  ['Virgin Passion Fruit Martini', 300, 'Passion fruit, pineapple juice and lime, with a side shot of Sprite'],
  ['Virgin Sunrise', 300, 'Orange juice over ice with raspberry settling at the bottom'],
 ]],
 ['Smoothies', [
  ['Mango Smoothie', 300], ['Passion Fruit Smoothie', 300],
  ['Mixed Berry Smoothie', 300, 'Strawberry, raspberry and blueberry'],
 ]],
 ['Milkshakes', [
  ['Vanilla Milkshake', 300], ['Chocolate Milkshake', 300], ['Strawberry Milkshake', 300], ['Mango Milkshake', 300], ['Oreo Milkshake', 350],
 ]],
 ['Fresh Squeezed Juices', [
  ['Orange', 250], ['Pineapple', 250], ['Watermelon', 250], ['Mixed Fruit', 300, 'Banana, papaya, pineapple and mango'],
 ]],
 ['Soft Drinks', [
  ['Coca Cola', 100], ['Diet Coke', 100], ['Sprite', 100], ['Fanta Orange', 100], ['Soda', 100], ['Bitter Lemon', 100], ['Tonic Water', 100], ['Red Bull', 200],
 ]],
 ['Iced Coffee and Tea', [
  ['Iced Coffee', 200], ['Iced Americano', 200], ['Iced Lemon Tea', 150], ['Peach Iced Tea', 200], ['Passion Fruit Iced Tea', 200],
 ]],
 ['Coffee', [
  ['Espresso', 150], ['Americano', 150], ['Cappuccino', 200], ['Café Latte', 200],
 ]],
 ['Classic Tea', [
  ['Green Tea', 100], ['English Breakfast', 100], ['Earl Grey', 100], ['Chamomile', 100], ['Peppermint', 100],
 ]],
 ['Long Drinks', [
  ['Vodka Red Bull', 400], ['Jack and Coke', 450], ['Gin and Tonic', 400], ['Cuba Libre (Rum and Coke)', 350], ['Screwdriver (Vodka and Orange)', 350],
 ]],
 ['Beer', [['Draught Beer', 300], ['Bottled Beer', 350]]],
 ['Wine by the Bottle', [['Red Wine', 1500], ['White Wine', 1500], ['Rosé Wine', 1500]]],
 ['Vodka', [['Absolut Blue', 250], ['Smirnoff Blue', 200], ['Stolichnaya', 200]]],
 ['Whisky', [
  ['Johnnie Walker Black Label', 400], ['Chivas Regal 12 Years', 400], ['Johnnie Walker Red Label', 250], ["Jack Daniel's", 300], ["Ballantine's", 200],
 ]],
 ['Rum', [['Bacardi White', 200], ['Bacardi Gold', 200], ['Captain Morgan Dark', 200]]],
 ['Gin', [['Bombay Sapphire', 300], ['Beefeater', 250]]],
 ['Brandy / Cognac', [['Hennessy VS', 400], ['Napoleon', 200]]],
 ['Tequila', [['Jose Cuervo Silver', 250], ['Jose Cuervo Gold', 250]]],
];
export const beverageCategories = beverageSections.map(([category]) => category);
export const foodCategories = ['Meals', 'Snacks', 'Desserts'];
export const menuCategories = [...beverageCategories, ...foodCategories, 'Drinks'];
export const beverageMenu = beverageSections.flatMap(([category, items]) => items.map(([name, price, description = '']) => ({name, price, description, category})));
