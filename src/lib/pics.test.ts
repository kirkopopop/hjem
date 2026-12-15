import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ALL_PICS, eventPic, foodPic, groceryPic, taskPic, thingPic } from "./pics";

describe("pictures from words", () => {
  it("has a drawing for every picture it can name", () => {
    for (const p of ALL_PICS) expect(existsSync(`public/pics/${p}.svg`), p).toBe(true);
  });

  it("knows groceries in English, Russian and Danish", () => {
    expect(groceryPic("Bananas", "produce")).toBe("banana");
    expect(groceryPic("Молоко", "dairy")).toBe("milk");
    expect(groceryPic("Rugbrød", "bakery")).toBe("bread");
    expect(groceryPic("Cod fillet", "meat")).toBe("fish");
    expect(groceryPic("Nappies size 4", "household")).toBe("nappies");
  });

  it("prefers the more specific word", () => {
    expect(groceryPic("Peanut butter", "pantry")).toBe("nuts");
    expect(groceryPic("Frozen peas", "frozen")).toBe("peas");
    expect(groceryPic("Coconut milk", "pantry")).toBe("can");
    expect(groceryPic("Ice cream", "frozen")).toBe("icecream");
    expect(groceryPic("Sweet potato", "produce")).toBe("potato");
  });

  it("does not match inside other words", () => {
    expect(groceryPic("Shampoo", "household")).toBe("soap");
    expect(taskPic("Steam the curtains")).toBeNull();
    expect(taskPic("Reheat leftovers")).toBeNull();
  });

  it("falls back to the aisle for groceries it doesn't know", () => {
    expect(groceryPic("Xyz", "dairy")).toBe("milk");
    expect(groceryPic("Xyz", "other")).toBe("basket");
  });

  it("reads tasks by what they are about, not by the verb", () => {
    expect(taskPic("Call the plumber about the kitchen tap")).toBe("wrench");
    expect(taskPic("Book the paediatrician")).toBe("doctor");
    expect(taskPic("Take out recycling")).toBe("bin");
    expect(taskPic("Fix the bike light")).toBe("bike");
    expect(taskPic("Water the plants")).toBe("watering");
    expect(taskPic("Pay the rent")).toBe("money");
    expect(taskPic("Order passport for Oscar")).toBe("passport");
    expect(taskPic("Call grandma")).toBe("phone");
    expect(taskPic("Think about it")).toBeNull();
  });

  it("gives events a picture only when a word says so", () => {
    expect(eventPic("Swimming with Oscar")).toBe("swim");
    expect(eventPic("Dentist")).toBe("tooth");
    expect(eventPic("Date night")).toBe("dinner");
    expect(eventPic("Parents evening")).toBe("school");
    expect(eventPic("Update the date")).toBeNull();
  });

  it("shows things by name, then by category", () => {
    expect(thingPic("Espresso machine")).toBe("coffeemachine");
    expect(thingPic("Cat water fountain", "other")).toBe("fountain");
    expect(thingPic("Robot vacuum cleaner", "appliance")).toBe("vacuum");
    expect(thingPic("Road bike", "sports")).toBe("bike");
    expect(thingPic("Desk lamp")).toBe("lamp");
    expect(thingPic("Book: The Overstory")).toBe("book");
    expect(thingPic("Xyz", "furniture")).toBe("sofa");
    expect(thingPic("Xyz")).toBe("gift");
  });

  it("knows the baby's foods", () => {
    expect(foodPic("Porridge")).toBe("porridge");
    expect(foodPic("Salmon")).toBe("fish");
    expect(foodPic("Egg")).toBe("eggs");
    expect(foodPic("Something new")).toBe("pan");
  });
});
