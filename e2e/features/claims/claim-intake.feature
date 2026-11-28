@claims @flow:claim-intake
Feature: Claim intake

  Scenario: Advisor uploads a packet and keeps the documents
    Given I am on the login page
    When I sign in with the demo password
    Then I see the claims desk
    When I open the new claim page
    And I fill the claim email subject with "Colisão na Avenida da Liberdade"
    And I attach the demo packet files
    And I submit the claim packet
    Then I land on a claim detail page
    And I see "policy.pdf"
    And I see "damage-front.png"
    And I see "damage-rear.png"
    And I see "invoice.pdf"
    When I reload the page
    Then I see "policy.pdf"
    And I see "invoice.pdf"

  Scenario: Advisor uploads an unsupported file
    Given I am on the login page
    When I sign in with the demo password
    Then I see the claims desk
    When I open the new claim page
    And I fill the claim email subject with "Ficheiro inválido"
    And I attach an unsupported text file
    And I submit the claim packet
    Then I see "Only PDF, PNG and JPEG files are accepted."
    And I remain on the new claim page
    And I do not see a claim titled "Ficheiro inválido"

  Scenario: Advisor loads the demo packet
    Given I am on the login page
    When I sign in with the demo password
    Then I see the claims desk
    When I open the new claim page
    And I load the demo packet
    Then I land on a claim detail page
    And I see "policy.pdf"
    And I see "damage-front.png"
    And I see "damage-rear.png"
    And I see "invoice.pdf"
